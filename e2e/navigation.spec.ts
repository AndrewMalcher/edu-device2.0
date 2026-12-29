import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { setScope } from "../src/infrastructure/scope";
import {session,runtime} from "./session";
import { db } from "../src/infrastructure/db";
import { execute } from "../src/application/secure";


test.afterAll(async () => {
  await runtime.$disconnect();
  await db.$disconnect();
});

test("rota privada, botão Google sem credenciais e página de recusa", async ({
  page,
}) => {
  await page.goto("/?page=pessoas");
  await expect(page).toHaveURL(/login/);
  await expect(
    page.getByRole("button", { name: "Entrar com Google" }),
  ).toBeDisabled();
  await expect(page.getByText("Entrar no ambiente local")).toHaveCount(0);
  await page.goto("/login?error=AccessDenied");
  await expect(
    page.getByRole("heading", { name: "Acesso não liberado" }),
  ).toBeVisible();
});
test("onboarding, painel administrativo, usuários, preferências e encerramento", async ({
  page,
}) => {
  const sid = await session(page, "admin@edu.test");
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Boas-vindas/ }),
  ).toBeVisible();
  await page.locator("[name=accepted]").check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.getByLabel("Período", { exact: true }).selectOption("14");
  await expect(page).toHaveURL(/days=14/);
  await page.getByRole("link", { name: "Reservas", exact: true }).click();
  await page.getByLabel("Detalhes da reserva").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Usuários" }).click();
  await page.getByRole("button", { name: "Novo usuário" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=name]").fill("Ana Docente");
  await dialog.locator("[name=email]").fill("convite@edu.test");
  await dialog.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tbody")).toContainText("convite@edu.test");
  await page.keyboard.press("Escape");
  await page.locator("[name=q]").fill("convite");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: /Editar acesso/ }).click();
  await dialog.locator("[name=status]").selectOption("BLOCKED");
  page.once("dialog", (d) => d.accept());
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.locator("tbody")).toContainText("Bloqueado");
  await page.keyboard.press("Escape");
  await page.goto("/?page=perfil");
  await page.locator("[name=theme]").selectOption("dark");
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Abrir menu").click();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByText("Reservas por dia")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByLabel("Abrir menu").click();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page).toHaveURL(/login/);
  expect(
    (await db.authSession.findUniqueOrThrow({ where: { id: sid } })).revokedAt,
  ).toBeTruthy();
  await page.goto("/");
  await expect(page).toHaveURL(/login/);
});
test("professor, troca de instituição, acesso administrativo indevido e bloqueio em sessão", async ({
  page,
}) => {
  const user = await db.user.findUniqueOrThrow({
    where: { email: "1@edu.test" },
  });
  const other = await db.organization.create({
    data: {
      name: "Segundo campus",
      organizationsettings: {
        create: {
          timezone: "America/Manaus",
          advanceDays: 15,
          cancelMinutes: 15,
          simultaneousLimit: 2,
        },
      },
    },
  });
  await db.organizationMembership.updateMany({
    where: { userId: user.id },
    data: { acceptedAt: new Date() },
  });
  await db.organizationMembership.create({
    data: {
      userId: user.id,
      organizationId: other.id,
      role: "IT_OPERATOR",
      acceptedAt: new Date(),
    },
  });
  await session(page, user.email);
  await page.goto("/?org=escola-local&page=pessoas");
  await expect(
    page.getByRole("heading", { name: "Página indisponível" }),
  ).toBeVisible();
  await page.goto("/?org=escola-local");
  await expect(page.getByRole("heading", { name: "Início" })).toBeVisible();
  await page.getByLabel("Instituição", { exact: true }).selectOption(other.id);
  await expect(
    page.getByRole("heading", { name: "Visão geral" }),
  ).toBeVisible();
  await expect(page.getByText("Nenhuma reserva futura.")).toBeVisible();
  await db.user.update({ where: { id: user.id }, data: { active: false } });
  await page.reload();
  await expect(page).toHaveURL(/login/);
  await page.context().clearCookies();
  await session(page, "admin@edu.test");
  await page.goto("/?org=" + other.id + "&page=pessoas");
  await expect(
    page.getByRole("heading", { name: "Página indisponível" }),
  ).toBeVisible();
  expect(
    await db.auditLog.count({
      where: { result: "DENIED", action: "Acesso não autorizado" },
    }),
  ).toBeGreaterThanOrEqual(2);
});
test("superadministrador cria instituição, consulta administrador e auditoria", async ({
  page,
}) => {
  const root = await db.user.create({
    data: {
      name: "Gestão global",
      email: "root@edu.test",
      superAdmin: true,
      acceptedAt: new Date(),
    },
  });
  await session(page, root.email);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Visão global" }),
  ).toBeVisible();
  await page.goto("/?org=global&page=instituicoes&create=1");
  const values = {
    name: "Colégio Aurora",
    shortName: "CA",
    cnpj: "11.222.333/0001-81",
    phone: "9230000000",
    contactEmail: "contato@aurora.test",
    address: "Rua Norte, 80",
    domains: "aurora.test",
    adminName: "Maria Aurora",
    adminEmail: "gestao@aurora.test",
  };
  for (const [name, v] of Object.entries(values))
    await page.locator("[name=" + name + "]").fill(v);
  await page.getByRole("button", { name: "Cadastrar instituição" }).click();
  await expect(page.locator("tbody")).toContainText("Colégio Aurora");
  await page.goto("/?org=global&page=administradores");
  await expect(page.locator("tbody")).toContainText("gestao@aurora.test");
  await page.goto("/?org=global&page=auditoria");
  await expect(page.locator("tbody")).toContainText("Criação da instituição");
});

test("RLS oculta linhas fora do escopo, inclusive quando falta o filtro da consulta", async () => {
  const other = await db.organization.create({
    data: { name: "Outro campus" },
  });
  const item = await db.resourceType.create({
    data: { organizationId: other.id, name: "Teste isolado" },
  });
  expect(await runtime.organization.count()).toBe(0);
  await runtime.$transaction(async (tx) => {
    await setScope(tx, "escola-local");
    expect(await tx.organization.count()).toBe(1);
    expect(
      await tx.organization.findUnique({ where: { id: other.id } }),
    ).toBeNull();
    expect(
      await tx.resourceType.findUnique({ where: { id: item.id } }),
    ).toBeNull();
    expect(await tx.device.count()).toBeGreaterThan(0);
    expect(
      await tx.organization.updateMany({
        where: { id: other.id },
        data: { name: "Indevido" },
      }),
    ).toEqual({ count: 0 });
    await setScope(tx, other.id);
    expect(await tx.user.count()).toBe(0);
    expect(await tx.device.count()).toBe(0);
    expect(await tx.organizationMembership.count()).toBe(0);
    expect(await tx.auditLog.count()).toBe(0);
    await setScope(tx, "global");
    expect(await tx.device.count()).toBe(0);
  });
  expect(await runtime.organization.count()).toBe(0);
  await expect(
    runtime.$transaction(async (tx) => {
      await setScope(tx, "global");
      await tx.user.create({
        data: { name: "Teste", email: "denied@edu.test", superAdmin: true },
      });
    }),
  ).rejects.toThrow(/row-level security/);
});

test("ações recusam termos pendentes, permissões ausentes, outro contexto e sessão revogada", async ({
  page,
}) => {
  const user = await db.user.findUniqueOrThrow({
    where: { email: "2@edu.test" },
  });
  const sid = await session(page, user.email);
  let calls = 0;
  async function protectedOperation() {
    calls++;
  }
  const run = (permission: string, org = "escola-local") =>
    execute(sid, org, permission, protectedOperation);
  expect((await run("profile.manage")).ok).toBe(false);
  await db.organizationMembership.updateMany({
    where: { userId: user.id },
    data: { acceptedAt: new Date() },
  });
  expect((await run("users.manage")).ok).toBe(false);
  expect((await run("profile.manage", "global")).ok).toBe(false);
  expect(calls).toBe(0);
  expect((await run("profile.manage")).ok).toBe(true);
  await db.authSession.update({
    where: { id: sid },
    data: { revokedAt: new Date() },
  });
  expect((await run("profile.manage")).ok).toBe(false);
  expect(calls).toBe(1);
  expect(
    await db.auditLog.count({
      where: { actorUserId: user.id, result: "DENIED" },
    }),
  ).toBeGreaterThanOrEqual(3);
});
