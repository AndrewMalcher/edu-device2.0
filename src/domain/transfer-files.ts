import { parse } from "csv-parse/sync";
import { z } from "zod";
import { zipSync, strToU8 } from "fflate";
import {
  columns,
  ensure,
  fields,
  FileError,
  formula,
  maxBytes,
  maxRows,
  readRows,
  type Cells,
  type Format,
} from "./transfer";
import { readWorkbook } from "./transfer-workbook";

const quote = (value: string) =>
  '"' + (formula.test(value) ? "'" : "") + value.replaceAll('"', '""') + '"';
const xml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rels =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
function workbook(rows: string[][]) {
  // Explicit inline strings keep identifiers and leading zeroes intact. Never emit a formula.
  const body = rows
    .map(
      (values, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        values
          .map(
            (v, j) =>
              '<c r="' +
              String.fromCharCode(65 + j) +
              (i + 1) +
              '" t="inlineStr"><is><t xml:space="preserve">' +
              xml(v) +
              "</t></is></c>",
          )
          .join("") +
        "</row>",
    )
    .join("");
  const relation = (type: string, target: string) =>
    strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
        rels +
        "/" +
        type +
        '" Target="' +
        target +
        '"/></Relationships>',
    );
  return zipSync(
    {
      "[Content_Types].xml": strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      ),
      "_rels/.rels": relation("officeDocument", "xl/workbook.xml"),
      "xl/workbook.xml": strToU8(
        '<workbook xmlns="' +
          ns +
          '" xmlns:r="' +
          rels +
          '"><sheets><sheet name="Inventário" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      "xl/_rels/workbook.xml.rels": relation(
        "worksheet",
        "worksheets/sheet1.xml",
      ),
      "xl/worksheets/sheet1.xml": strToU8(
        '<worksheet xmlns="' +
          ns +
          '"><cols><col min="1" max="' +
          columns.length +
          '" width="23" customWidth="1"/></cols><sheetData>' +
          body +
          "</sheetData></worksheet>",
      ),
    },
    { level: 4 },
  );
}
export function writeFile(format: Format, records: Cells[]) {
  const rows = [fields, ...records].map((data) =>
    columns.map((key) => data[key]),
  );
  if (format === "xlsx") return workbook(rows);
  return strToU8(
    "\uFEFF" +
      rows.map((values) => values.map(quote).join(";")).join("\r\n") +
      "\r\n",
  );
}
function readCSV(bytes: Uint8Array) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const delimiter = text.split(/\r?\n/, 1)[0].includes(";") ? ";" : ",";
  const records: unknown[] = parse(text, {
    delimiter,
    info: true,
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
    max_record_size: 32768,
    to: maxRows + 2,
  });
  const entry = z.object({
    record: z.array(z.string()).max(columns.length + 1),
    info: z.object({ lines: z.number() }),
  });
  return records.map((row) => {
    const { record, info } = entry.parse(row);
    return { line: info.lines, values: record };
  });
}
export function parseFile(format: Format, bytes: Uint8Array) {
  ensure(
    bytes.length > 0 && bytes.length <= maxBytes,
    "Escolha um arquivo com até 768 KiB.",
  );
  try {
    return readRows(format === "csv" ? readCSV(bytes) : readWorkbook(bytes));
  } catch (e) {
    if (e instanceof FileError) throw e;
    throw new FileError(
      "Arquivo inválido. Use o modelo XLSX ou CSV codificado em UTF-8.",
    );
  }
}
