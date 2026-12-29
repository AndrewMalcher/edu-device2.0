import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { session } from "./session";

test("manutenções simultâneas só liberam o equipamento após a última conclusão", async ({
  page,
}) => {
  await session(page, "gestao@inventario.test");
  const dashboard = "/?org=inventario-local&page=inventario";
  const list = "/?org=inventario-local&page=manutencoes";
  const code = "CHR-02-025";
  const label = "Conectores " + randomUUID().slice(0, 6);
  async function maintenanceCount() {
    await page.goto(dashboard);
    await expect(
      page.getByRole("heading", { name: "Capacidade atual" }),
    ).toBeVisible();
    const count = page
      .getByText("Em manutenção", { exact: true })
      .and(page.locator("dt"))
      .locator("+ dd");
    return Number(await count.textContent());
  }
  const before = await maintenanceCount();
  for (const n of [1, 2]) {
    await page.goto(list);
    await page.getByRole("link", { name: "Nova manutenção" }).click();
    const submit = page.getByRole("button", { name: "Registrar manutenção" });
    await expect(submit).toBeEnabled();
    const equipment = page.locator("select[name=deviceId]");
    const option = equipment.locator("option").filter({ hasText: code });
    await equipment.selectOption((await option.getAttribute("value"))!);
    await page.locator("[name=title]").fill(label + " " + n);
    await page.locator("[name=reason]").fill("Testar a porta de carregamento");
    await page.locator("select[name=status]").selectOption("IN_PROGRESS");
    await submit.click();
    await expect(
      page.locator("tr").filter({ hasText: label + " " + n }),
    ).toContainText("Em andamento");
  }
  expect(await maintenanceCount()).toBe(before + 1);
  for (const n of [1, 2]) {
    await page.goto(list);
    await page
      .locator("tr")
      .filter({ hasText: label + " " + n })
      .getByRole("link", { name: "Detalhes" })
      .click();
    const save = page.getByRole("button", { name: "Salvar andamento" });
    await expect(save).toBeEnabled();
    await page.locator("select[name=status]").selectOption("COMPLETED");
    const confirm = page.locator("select[name=finalStatus]");
    await expect(confirm).toHaveValue("");
    if (n === 1)
      await expect(confirm.locator("option[value=AVAILABLE]")).toHaveCount(0);
    await confirm.selectOption(n === 1 ? "MAINTENANCE" : "AVAILABLE");
    await page.locator("[name=solution]").fill("Conector testado");
    page.once("dialog", (dialog) => dialog.accept());
    await save.click();
    await expect(page.getByText("Concluída", { exact: true })).toBeVisible();
    expect(await maintenanceCount()).toBe(n === 1 ? before + 1 : before);
  }
});
