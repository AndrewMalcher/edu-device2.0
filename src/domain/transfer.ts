export const fields = {
  name: "Nome",
  code: "Código",
  type: "Tipo",
  asset: "Patrimônio",
  serial: "Série",
  manufacturer: "Fabricante",
  model: "Modelo",
  description: "Descrição",
  acquiredOn: "Aquisição",
  acquisitionValue: "Valor",
  condition: "Conservação",
  status: "Status",
  building: "Bloco",
  room: "Sala",
  cart: "Carrinho",
  location: "Local de armazenamento",
  notes: "Observações",
};
export type Field = keyof typeof fields;
export const columns = Object.keys(fields) as Field[];
export type Cells = Record<Field, string>;
export type InputRow = { line: number; data: Cells };
export type Format = "csv" | "xlsx";
export const maxRows = 100;
export const maxBytes = 768 * 1024;
export const maxExportRows = 2000;
export const formula = /^[\s\p{Cf}\p{Cc}]*[=+@\-＝＋＠－]/u;
export const norm = (s: string) => s.trim().toUpperCase();
export class FileError extends Error {}
export function ensure(
  ok: unknown,
  message = "Planilha inválida ou não compatível. Use o modelo fornecido.",
): asserts ok {
  if (!ok) throw new FileError(message);
}
export function readRows(
  source: { line: number; values: string[] }[],
): InputRow[] {
  const header = source.shift()?.values;
  ensure(
    header &&
      header.length === columns.length &&
      columns.every((key, i) => norm(header[i] ?? "") === norm(fields[key])),
    "O cabeçalho não corresponde ao modelo. Mantenha as colunas na ordem original.",
  );
  ensure(
    source.length <= maxRows,
    "São permitidos até " + maxRows + " registros.",
  );
  const rows: InputRow[] = [];
  let length = 0;
  for (const { line, values } of source) {
    ensure(
      values.length <= columns.length,
      "Linha " + line + " contém colunas extras.",
    );
    if (!values.some((v) => v.trim())) continue;
    const data = {} as Cells;
    for (const [i, key] of columns.entries()) {
      const value = (values[i] ?? "").trim();
      ensure(
        value.length <= 4096 &&
          !/[\p{Cc}]/u.test(value.replace(/[\t\r\n]/g, "")),
        "Linha " +
          line +
          " · " +
          fields[key] +
          " contém caracteres inválidos ou excesso de texto.",
      );
      length += value.length;
      ensure(
        length <= maxBytes,
        "O conteúdo das células excede o limite permitido.",
      );
      data[key] = value;
    }
    rows.push({ line, data });
  }
  ensure(rows.length, "Inclua pelo menos um equipamento após o cabeçalho.");
  return rows;
}
