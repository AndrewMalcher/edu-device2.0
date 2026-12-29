import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, expect, test } from "vitest";
import type { Prisma } from "@prisma/client";
import { db } from "../src/infrastructure/db";
import { contextsFor } from "../src/application/access";
import {
  transferScope,
  preview,
  confirmImport,
  exportData,
} from "../src/application/transfer";
import { columns, type Cells } from "../src/domain/transfer";
import { writeFile } from "../src/domain/transfer-files";

afterAll(() => db.$disconnect());
const local =
  new URL(process.env.DATABASE_URL || "postgres://localhost").hostname ===
  "127.0.0.1";
async function fixture(tx: Prisma.TransactionClient) {
  const settings = {
    timezone: "America/Manaus",
    advanceDays: 7,
    cancelMinutes: 30,
    simultaneousLimit: 1,
  };
  const school = () =>
    tx.organization.create({
      data: { name: randomUUID(), organizationsettings: { create: settings } },
    });
  const { id: organizationId } = await school();
  const other = await school();
  const user = await tx.user.create({
    data: { name: "Administração", email: randomUUID() + "@test.invalid" },
  });
  await tx.organizationMembership.createMany({
    data: [organizationId, other.id].map((id) => ({
      userId: user.id,
      organizationId: id,
      role: "ADMIN",
      acceptedAt: new Date(),
    })),
  });
  const contexts = await contextsFor(tx, user.id);
  const ctx = contexts.find((m) => m.org === organizationId)!;
  const second = contexts.find((m) => m.org === other.id)!;
  const { id: typeId } = await tx.resourceType.create({
    data: { organizationId, name: "Teste", mode: "GROUPED" },
  });
  const building = await tx.building.create({
    data: { organizationId, code: "A", name: "Bloco da escola" },
  });
  const room = await tx.room.create({
    data: {
      organizationId,
      code: "A-S",
      buildingId: building.id,
      name: "Depósito",
    },
  });
  await tx.deviceCart.create({
    data: {
      organizationId,
      name: "Agrupador",
      code: "C",
      roomId: room.id,
      capacity: 1,
      typeId,
    },
  });
  const blank = Object.fromEntries(columns.map((k) => [k, ""])) as Cells;
  const row = {
    ...blank,
    name: "Equipamento",
    code: "NUM001",
    asset: "P001",
    serial: "S001",
    type: "Teste",
    condition: "Bom",
    status: "Disponível",
    cart: "C",
    room: "A-S",
    building: "A",
  };
  return { row, ctx, second };
}
function isolated(
  name: string,
  work: (
    tx: Prisma.TransactionClient,
    context: Awaited<ReturnType<typeof fixture>>,
  ) => Promise<void>,
) {
  test.skipIf(!local)(name, async () => {
    const rollback = new Error("Descartar registros do teste");
    try {
      await db.$transaction(
        async (tx) => {
          await work(tx, await fixture(tx));
          throw rollback;
        },
        { timeout: 10000 },
      );
    } catch (e) {
      if (e !== rollback) throw e;
    }
  });
}

isolated(
  "prévia não cadastra ativos, confirmação é única, auditada e restrita ao autor",
  async (tx, { row, ctx, second }) => {
    const batch = await preview(tx, ctx, "xlsx", writeFile("xlsx", [row]));
    expect(batch.failures).toBe(0);
    expect(await exportData(tx, ctx, {}, "xlsx")).toEqual([]);
    await expect(confirmImport(tx, second, batch.id)).rejects.toThrow(
      "indisponível",
    );
    await expect(
      confirmImport(tx, { ...ctx, memberId: randomUUID() }, batch.id),
    ).rejects.toThrow("indisponível");
    expect(await confirmImport(tx, ctx, batch.id)).toBe(1);
    await expect(confirmImport(tx, ctx, batch.id)).rejects.toThrow(
      "indisponível",
    );
    expect(await exportData(tx, ctx, { q: row.serial }, "csv")).toEqual([row]);
    expect(await exportData(tx, ctx, { status: "LOST" }, "csv")).toEqual([]);
    expect(await exportData(tx, second, {}, "csv")).toEqual([]);
    expect(
      await tx.auditLog.count({
        where: { organizationId: ctx.org, targetId: batch.id },
      }),
    ).toBe(2);
  },
);

isolated(
  "prévia detalha os erros por linha sem criar referências",
  async (tx, { row, ctx }) => {
    const batch = await preview(
      tx,
      ctx,
      "csv",
      writeFile("csv", [
        row,
        { ...row, code: row.code.toLowerCase() },
        {
          ...row,
          type: "Desconhecido",
          room: "X",
          status: "Erro",
          condition: "?",
        },
      ]),
    );
    expect(batch.failures).toBe(2);
    const items = await tx.inventoryImportItem.findMany({
      where: { importId: batch.id },
      orderBy: { line: "asc" },
    });
    expect(items[1].line).toBe(3);
    for (const label of [
      "Código",
      "Série",
      "Patrimônio",
      "capacidade excedida",
    ])
      expect(items[1].error).toContain(label);
    for (const label of ["Conservação", "Status", "Tipo", "Sala"])
      expect(items[2].error).toContain(label);
    await expect(confirmImport(tx, ctx, batch.id)).rejects.toThrow();
    expect(
      await tx.resourceType.count({ where: { organizationId: ctx.org } }),
    ).toBe(1);
    expect(await tx.device.count({ where: { organizationId: ctx.org } })).toBe(
      0,
    );
  },
);

isolated(
  "revalida duplicidades na confirmação e rejeita vínculos externos",
  async (tx, { row, ctx, second }) => {
    const data = writeFile("csv", [row]);
    const failed = await preview(tx, second, "csv", data);
    expect(failed.failures).toBe(1);
    const first = await preview(tx, ctx, "csv", data);
    const next = await preview(tx, ctx, "csv", data);
    await confirmImport(tx, ctx, first.id);
    await expect(confirmImport(tx, ctx, next.id)).rejects.toThrow(
      /Linha 2.*já cadastrado/,
    );
    expect(() => transferScope({ ...ctx, role: "IT_OPERATOR" })).toThrow();
    expect(() => transferScope({ ...ctx, permissions: [] })).toThrow();
  },
);
