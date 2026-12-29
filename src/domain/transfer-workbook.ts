import { crc32, inflateRawSync } from "node:zlib";
import { SaxesParser } from "saxes";
import { ensure, columns, FileError, maxRows } from "./transfer";

const utf8 = new TextDecoder("utf-8", { fatal: true });
const unsupported =
  "Use uma única planilha simples, sem macros, vínculos externos, objetos ou conteúdo ativo.";
const limit = "A planilha excedeu o limite de extração.";
const allowed =
  /^(?:\[Content_Types\]\.xml|_rels\/\.rels|docProps\/(?:app|core|custom)\.xml|xl\/(?:_rels\/workbook\.xml\.rels|workbook\.xml|styles\.xml|theme\/theme1\.xml|sharedStrings\.xml|worksheets\/sheet1\.xml))$/;

// Restricted ZIP subset. Extraction never touches the filesystem. Count actual output bytes,
// independently of ZIP metadata, before parsing any XML.
function parts(bytes: Uint8Array) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = (pos: number) => header.getUint16(pos, true);
  const u32 = (pos: number) => header.getUint32(pos, true);
  const end = bytes.length - 22;
  ensure(end >= 0 && u32(end) === 0x06054b50 && u32(end + 4) === 0);
  const count = u16(end + 10),
    directory = u32(end + 16);
  ensure(count > 0 && count <= 32 && directory + u32(end + 12) === end, limit);
  const result = new Map<string, string>();
  let pos = directory,
    budget = 4 * 1024 * 1024;
  for (let i = 0; i < count; i++) {
    ensure(u32(pos) === 0x02014b50);
    const method = u16(pos + 10),
      flags = u16(pos + 8),
      size = u32(pos + 20),
      expanded = u32(pos + 24),
      filenameSize = u16(pos + 28),
      start = u32(pos + 42);
    const name = utf8.decode(bytes.subarray(pos + 46, pos + 46 + filenameSize));
    ensure(
      (method === 0 || method === 8) && !(flags & 1) && !result.has(name),
      unsupported,
    );
    ensure(
      u32(start) === 0x04034b50 &&
        u16(start + 8) === method &&
        u16(start + 26) === filenameSize &&
        utf8.decode(bytes.subarray(start + 30, start + 30 + filenameSize)) ===
          name,
    );
    const dataStart = start + 30 + filenameSize + u16(start + 28);
    ensure(dataStart + size <= directory && expanded <= budget, limit);
    const compressed = bytes.subarray(dataStart, dataStart + size);
    const expected = u32(pos + 16);
    pos += 46 + filenameSize + u16(pos + 30) + u16(pos + 32);
    if (name.endsWith("/") && expanded === 0) continue;
    ensure(allowed.test(name), unsupported);
    const data =
      method === 0
        ? compressed
        : inflateRawSync(compressed, {
            maxOutputLength: Math.max(1, expanded),
          });
    ensure(data.length === expanded && crc32(data) === expected);
    budget -= data.length;
    result.set(name, utf8.decode(data));
  }
  ensure(pos === end);
  for (const part of [
    "[Content_Types].xml",
    "xl/workbook.xml",
    "xl/worksheets/sheet1.xml",
    "xl/_rels/workbook.xml.rels",
    "_rels/.rels",
  ])
    ensure(result.has(part));
  return result;
}
type Handlers = {
  open?: (tag: string, attrs: Record<string, string>) => void;
  close?: (tag: string) => void;
  text?: (value: string) => void;
};
function xml(source: string, handlers: Handlers = {}) {
  let depth = 0;
  const parser = new SaxesParser({ xmlns: false });
  const reject = () => {
    throw new FileError(unsupported);
  };
  parser.on("doctype", reject);
  parser.on("processinginstruction", reject);
  parser.on("opentag", ({ name, attributes }) => {
    ensure(++depth <= 48, limit);
    const tag = name.split(":").pop()!;
    if (
      attributes.TargetMode === "External" ||
      /macroenabled|vbaproject/i.test(attributes.ContentType ?? "") ||
      [
        "oleObject",
        "hyperlink",
        "externalReference",
        "definedName",
        "control",
        "DDELink",
      ].includes(tag)
    )
      reject();
    handlers.open?.(tag, attributes);
  });
  parser.on("closetag", ({ name }) => {
    handlers.close?.(name.split(":").pop()!);
    depth--;
  });
  if (handlers.text) {
    parser.on("text", handlers.text);
    parser.on("cdata", handlers.text);
  }
  parser.write(source).close();
}
function shared(source?: string) {
  const table: string[] = [];
  if (!source) return table;
  let value = "",
    text = false;
  xml(source, {
    open(tag) {
      if (tag === "si") value = "";
      if (tag === "t") text = true;
    },
    close(tag) {
      if (tag === "t") text = false;
      if (tag === "si") {
        ensure(table.length < 10000 && value.length <= 4096, limit);
        table.push(value);
      }
    },
    text(s) {
      if (text) value += s;
    },
  });
  return table;
}

export function readWorkbook(bytes: Uint8Array) {
  const files = parts(bytes);
  let sheets = 0;
  for (const [part, source] of files) {
    if (part === "xl/sharedStrings.xml" || part === "xl/worksheets/sheet1.xml")
      continue;
    xml(source, {
      open(tag, attrs) {
        if (tag === "sheet") sheets++;
        if (tag === "workbookPr")
          ensure(!["true", "1"].includes(attrs.date1904), unsupported);
      },
    });
  }
  ensure(sheets === 1, unsupported);
  const strings = shared(files.get("xl/sharedStrings.xml"));
  const rows: { line: number; values: string[] }[] = [];
  let row = 0,
    index = 0,
    values: string[] = [],
    inRow = false,
    inCell = false,
    text = false;
  let value = "",
    kind = "",
    formula = false;
  xml(files.get("xl/worksheets/sheet1.xml")!, {
    open(tag, attrs) {
      if (tag === "row") {
        const line = attrs.r ? Number(attrs.r) : row + 1;
        ensure(
          !inRow && Number.isSafeInteger(line) && line > row && line <= 1048576,
        );
        row = line;
        inRow = true;
        values = [];
      }
      if (tag === "c") {
        ensure(inRow && !inCell);
        const ref = attrs.r ? /^([A-Z])(\d+)$/.exec(attrs.r) : null;
        ensure(
          !attrs.r || (ref && Number(ref[2]) === row),
          "Linha " + row + " com endereço de célula inválido.",
        );
        index = ref ? ref[1].charCodeAt(0) - 65 : values.length;
        ensure(
          index >= values.length && index < columns.length,
          "Linha " + row + " com coluna inválida ou repetida.",
        );
        inCell = true;
        kind = attrs.t ?? "n";
        value = "";
        formula = false;
      }
      if (tag === "f") {
        ensure(inCell, unsupported);
        formula = true;
      }
      if (inCell && (tag === "t" || tag === "v")) text = true;
    },
    text(s) {
      if (text) value += s;
    },
    close(tag) {
      if (tag === "v" || tag === "t") text = false;
      if (tag === "c") {
        // Never use a formula or its cached result, even if a workbook contains both.
        if (formula) value = "=FÓRMULA";
        else if (kind === "s") {
          ensure(/^\d+$/.test(value) && Number(value) < strings.length);
          value = strings[Number(value)];
        } else
          ensure(
            ["inlineStr", "n", "str", "d"].includes(kind),
            "Linha " + row + " com célula fora do formato do modelo.",
          );
        values[index] = value;
        inCell = false;
      }
      if (tag === "row") {
        if (values.some((v) => v.trim())) rows.push({ line: row, values });
        ensure(
          rows.length <= maxRows + 1,
          "São permitidos até " + maxRows + " registros.",
        );
        inRow = false;
      }
    },
  });
  return rows;
}
