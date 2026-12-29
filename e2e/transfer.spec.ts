import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { session } from "./session";
import { columns, type Cells } from "../src/domain/transfer";
import { parseFile, writeFile } from "../src/domain/transfer-files";

const school = "inventario-local";
const path = "/?org=" + school + "&page=importacao";

test("modelo, validação, importação de equipamentos e exportação filtrada", async ({
  page,
}) => {
  await session(page, "gestao@inventario.test");
  await page.goto(path);
  const code = "IMP-" + randomUUID().toUpperCase();
  const blank = Object.fromEntries(columns.map((key) => [key, ""])) as Cells;
  const item = {
    ...blank,
    name: "Dispositivo de teste",
    code,
    type: "Chromebook",
    status: "Disponível",
    condition: "Bom",
    room: "A-TI",
    building: "A",
    serial: "S-" + code,
  };
  const [template] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Modelo CSV" }).click(),
  ]);
  expect(await readFile(await template.path(), "utf8")).toContain(
    '"Código";"Tipo"',
  );
  const report = page.locator("#relatorio");
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "duplicados.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(writeFile("csv", [item, item])),
    });
  await page.getByRole("button", { name: "Validar arquivo" }).click();
  await expect(report).toContainText("repetido na linha 2");
  await expect(
    page.getByRole("button", { name: "Confirmar importação" }),
  ).toHaveCount(0);
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "importacao.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: Buffer.from(writeFile("xlsx", [item])),
    });
  await page.getByRole("button", { name: "Validar arquivo" }).click();
  await expect(report).toContainText("Aguardando confirmação");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Confirmar importação" }).click();
  await expect(report).toContainText("Concluída");
  await page.locator("input[name=q]").fill(code);
  for (const format of ["csv", "xlsx"] as const) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page
        .getByRole("button", { name: "Baixar " + format.toUpperCase() })
        .click(),
    ]);
    expect(
      parseFile(format, await readFile(await download.path())).map(
        (row) => row.data,
      ),
    ).toEqual([item]);
  }
});

for (const [email, org] of [
  ["ti@inventario.test", school],
  ["2@edu.test", "escola-local"],
]) {
  test("importação e exportação negadas para " + email, async ({ page }) => {
    await session(page, email);
    await page.goto("/?org=" + org + "&page=importacao");
    await expect(
      page.getByRole("heading", { name: "Página indisponível" }),
    ).toBeVisible();
    const response = await page.request.get(
      "/api/inventory/export?org=" + org + "&format=csv",
    );
    expect(response.status()).toBe(403);
  });
}
