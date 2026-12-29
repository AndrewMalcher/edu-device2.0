import { describe, expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  fields,
  columns,
  maxBytes,
  maxRows,
  formula,
} from "../src/domain/transfer";
import { parseFile, writeFile } from "../src/domain/transfer-files";

const blank = Object.fromEntries(
  columns.map((key) => [key, ""]),
) as typeof fields;
const data = {
  ...blank,
  name: 'Projetor <TI> & vídeo; teste "01"',
  code: "00012",
  asset: "010",
  notes: "linha 1\nlinha 2",
};
describe.each(["csv", "xlsx"] as const)("Modelo %s", (format) => {
  test("preserva identificadores, acentos e caracteres especiais", () => {
    const records = parseFile(format, writeFile(format, [data]));
    expect(records.map((r) => r.data)).toEqual([data]);
  });
  test("limita registros e tamanho", () => {
    expect(() =>
      parseFile(format, writeFile(format, Array(maxRows + 1).fill(data))),
    ).toThrow();
    expect(() => parseFile(format, new Uint8Array(maxBytes + 1))).toThrow(
      /768/,
    );
  });
});
test("CSV usa aspas, neutraliza fórmulas e preserva o número da linha", () => {
  for (const prefix of ["=", "+", "-", "@", "   =", "\t@", "＝"]) {
    const value = prefix + "1";
    const output = writeFile("csv", [{ ...data, name: value, notes: "" }]);
    expect(strFromU8(output)).toContain("\"'" + value + '"');
    expect(formula.test(value)).toBe(true);
    expect(parseFile("csv", output)[0].line).toBe(2);
  }
});
test("CSV também aceita vírgula e identifica linhas em branco", () => {
  const text =
    columns.map((k) => fields[k]).join(",") + "\r\n\r\nNome,C-1,Tipo";
  expect(parseFile("csv", strToU8(text))[0]).toMatchObject({
    line: 3,
    data: { code: "C-1" },
  });
});
test("XLSX não usa valores calculados de fórmulas", () => {
  const files = unzipSync(writeFile("xlsx", [data]));
  const sheet = "xl/worksheets/sheet1.xml";
  files[sheet] = strToU8(
    strFromU8(files[sheet]).replace(
      '<is><t xml:space="preserve">00012</t></is>',
      "<f>1+1</f><v>2</v>",
    ),
  );
  expect(parseFile("xlsx", zipSync(files))[0].data.code).toBe("=FÓRMULA");
});
test("XLSX rejeita macros, vínculos externos, DTD e dados descompactados em excesso", () => {
  const f = unzipSync(writeFile("xlsx", [data]));
  const extras: Record<string, Uint8Array>[] = [
    { "xl/vbaProject.bin": strToU8("macro") },
    { "xl/workbook.xml": strToU8("<!DOCTYPE x><workbook/>") },
    { "_rels/.rels": strToU8('<Relationship TargetMode="External"/>') },
    { "xl/sharedStrings.xml": new Uint8Array(4 * 1024 * 1024) },
  ];
  for (const extra of extras) {
    expect(() => parseFile("xlsx", zipSync({ ...f, ...extra }))).toThrow();
  }
});
