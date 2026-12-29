import "dotenv/config";
import { randomUUID } from "node:crypto";
import { test, expect, afterAll } from "vitest";
import { db } from "../src/infrastructure/db";
import { setScope } from "../src/infrastructure/scope";
import { contextsFor } from "../src/application/access";
import type { Tx } from "../src/application/secure";
import {
  maintenanceDetail,
  maintenanceForm,
  maintenanceList,
  progressMaintenance,
  registerMaintenance,
} from "../src/application/upkeep";
import {
  stockFilters,
  stockReport,
  reservableTypes,
} from "../src/application/stock";
import {
  localInstant,
  schedule,
  maintenanceQuery,
  closingOptions,
} from "../src/domain/upkeep";
import { changeStatus } from "../src/application/devices";

afterAll(() => db.$disconnect());

test("datas locais respeitam o fuso da escola e não aceitam horários ambíguos ou inexistentes", () => {
  expect(
    localInstant("2028-03-10T12:00", "America/Manaus")?.toISOString(),
  ).toBe("2028-03-10T16:00:00.000Z");
  expect(() => localInstant("2025-03-09T02:30", "America/New_York")).toThrow();
  expect(() => localInstant("2025-11-02T01:30", "America/New_York")).toThrow();
  expect(() =>
    schedule(
      {
        status: "SCHEDULED",
        plannedStartAt: "2025-11-02T01:30",
        dueAt: "2025-10-01T12:00",
      },
      "America/Manaus",
      new Date(0),
    ),
  ).toThrow();
});
test("não libera automaticamente um ativo com outra restrição", () => {
  expect(closingOptions("MAINTENANCE", true, true, true)).toEqual([
    "MAINTENANCE",
  ]);
  expect(closingOptions("MAINTENANCE", true, false, false)).toEqual([
    "BLOCKED",
  ]);
  expect(closingOptions("LOST", true, false, true)).toEqual(["LOST"]);
  expect(closingOptions("BLOCKED", false, false, true)).toEqual(["BLOCKED"]);
});

const integration = test.skipIf(
  new URL(process.env.DATABASE_URL || "postgres://localhost").hostname !==
    "127.0.0.1",
);
async function setup(tx: Tx) {
  const organization = await tx.organization.create({
    data: {
      name: randomUUID(),
      organizationsettings: {
        create: {
          timezone: "America/Manaus",
          advanceDays: 10,
          cancelMinutes: 10,
          simultaneousLimit: 1,
        },
      },
    },
  });
  const org = organization.id;
  async function context(role: "ADMIN" | "TEACHER" | "IT_OPERATOR") {
    const user = await tx.user.create({
      data: { name: randomUUID(), email: randomUUID() + "@campus.test" },
    });
    await tx.organizationMembership.create({
      data: {
        role,
        userId: user.id,
        organizationId: org,
        acceptedAt: new Date(),
      },
    });
    return (await contextsFor(tx, user.id))[0];
  }
  const admin = await context("ADMIN"),
    teacher = await context("TEACHER"),
    it = await context("IT_OPERATOR");
  const type = await tx.resourceType.create({
    data: { name: "Tablet", mode: "GROUPED", organizationId: org },
  });
  const building = await tx.building.create({
    data: { name: "A", code: "A", organizationId: org },
  });
  const room = await tx.room.create({
    data: {
      name: "Sala",
      code: "S",
      buildingId: building.id,
      organizationId: org,
    },
  });
  const cart = await tx.deviceCart.create({
    data: {
      name: "Carrinho",
      code: "C",
      capacity: 5,
      typeId: type.id,
      organizationId: org,
      roomId: room.id,
    },
  });
  const device = await tx.device.create({
    data: {
      name: "Tablet escolar",
      code: "T-01",
      asset: "PAT-01",
      serial: "SER-01",
      typeId: type.id,
      cartId: cart.id,
      organizationId: org,
      roomId: room.id,
      condition: "GOOD",
    },
  });
  const other = await tx.organization.create({ data: { name: randomUUID() } });
  const outsideType = await tx.resourceType.create({
    data: { name: "Visitante", organizationId: other.id },
  });
  const outsider = await tx.device.create({
    data: {
      name: "Privado",
      code: "T-01",
      typeId: outsideType.id,
      organizationId: other.id,
    },
  });
  const input = {
    deviceId: device.id,
    assigneeId: it.memberId,
    title: "Inspeção",
    reason: "Falha de vídeo",
    kind: "CORRECTIVE",
    blocking: "on",
    status: "IN_PROGRESS",
  };
  await setScope(tx, org);
  const status = async () =>
    (await tx.device.findUniqueOrThrow({ where: { id: device.id } })).status;
  const revision = async (id: string) => ({
    id,
    version: (
      await tx.maintenance.findUniqueOrThrow({ where: { id } })
    ).updatedAt.toISOString(),
  });
  return {
    org,
    device,
    outsider,
    admin,
    teacher,
    it,
    input,
    status,
    revision,
    room,
    cart,
    building,
    type,
  };
}
async function fixture(
  check: (tx: Tx, f: Awaited<ReturnType<typeof setup>>) => Promise<void>,
) {
  const discard = Error("Descartar dados do teste");
  try {
    await db.$transaction(
      async (tx) => {
        await check(tx, await setup(tx));
        throw discard;
      },
      { timeout: 15000 },
    );
  } catch (err) {
    if (err !== discard) throw err;
  }
}

integration(
  "manutenções simultâneas preservam bloqueio até a última conclusão confirmada",
  () =>
    fixture(async (tx, { admin, it, input, status, device, revision }) => {
      const a = await registerMaintenance(tx, it, input);
      const b = await registerMaintenance(tx, admin, {
        ...input,
        kind: "PREVENTIVE",
      });
      expect(await status()).toBe("MAINTENANCE");
      const finish = {
        status: "COMPLETED",
        solution: "Troca do cabo",
        finalStatus: "AVAILABLE",
      };
      await expect(
        changeStatus(tx, admin, device.id, "AVAILABLE", "Liberação"),
      ).rejects.toThrow(/impeditiva/);
      await expect(
        progressMaintenance(tx, it, { ...finish, ...(await revision(a)) }),
      ).rejects.toThrow(/Confirme/);
      await progressMaintenance(tx, it, {
        ...finish,
        ...(await revision(a)),
        finalStatus: "MAINTENANCE",
      });
      expect(await status()).toBe("MAINTENANCE");
      await progressMaintenance(tx, it, {
        ...(await revision(b)),
        status: "WAITING_PARTS",
      });
      await expect(
        progressMaintenance(tx, it, {
          ...(await revision(b)),
          ...finish,
          finalStatus: undefined,
        }),
      ).rejects.toThrow(/Confirme/);
      await progressMaintenance(tx, it, { ...(await revision(b)), ...finish });
      expect(await status()).toBe("AVAILABLE");
      expect(
        await tx.deviceStatusHistory.count({ where: { deviceId: device.id } }),
      ).toBe(2);
      expect((await maintenanceDetail(tx, it, b))?.events).toHaveLength(3);
      await expect(
        progressMaintenance(tx, it, { ...finish, ...(await revision(b)) }),
      ).rejects.toThrow(/permitida/);
    }),
);

integration(
  "agendamento, início, cancelamento e auditoria sem custo para o operador",
  () =>
    fixture(async (tx, { admin, it, input, status, revision, cart }) => {
      const id = await registerMaintenance(tx, admin, {
        ...input,
        status: "OPEN",
        cost: "22,50",
      });
      expect(await status()).toBe("AVAILABLE");
      expect(
        (await maintenanceDetail(tx, it, id))?.record.cost,
      ).toBeUndefined();
      expect(
        (await maintenanceDetail(tx, admin, id))?.record.cost?.toFixed(2),
      ).toBe("22.50");
      await progressMaintenance(tx, it, {
        ...(await revision(id)),
        status: "SCHEDULED",
        plannedStartAt: "2090-12-31T10:00",
        dueAt: "2090-12-31T11:00",
      });
      expect(
        (
          await maintenanceDetail(tx, it, id)
        )?.record.plannedStartAt?.toISOString(),
      ).toBe("2090-12-31T14:00:00.000Z");
      expect(await status()).toBe("AVAILABLE");
      await progressMaintenance(tx, it, {
        ...(await revision(id)),
        status: "IN_PROGRESS",
      });
      expect(await status()).toBe("MAINTENANCE");
      await progressMaintenance(tx, it, {
        ...(await revision(id)),
        status: "CANCELLED",
        finalStatus: "BLOCKED",
        solution: "Aguardando avaliação",
      });
      expect(await status()).toBe("BLOCKED");
      const result = await maintenanceList(
        tx,
        it,
        maintenanceQuery.parse({
          cartId: cart.id,
          status: "CANCELLED",
          q: "inspeção",
        }),
      );
      expect(result.total).toBe(1);
      expect((await maintenanceDetail(tx, it, id))?.events).toHaveLength(4);
    }),
);

integration("restrições por instituição, responsável, custo e perfil", () =>
  fixture(async (tx, { outsider, teacher, admin, it, input }) => {
    await expect(
      registerMaintenance(tx, admin, { ...input, deviceId: outsider.id }),
    ).rejects.toThrow(/encontrado/);
    await expect(
      registerMaintenance(tx, it, { ...input, assigneeId: teacher.memberId }),
    ).rejects.toThrow(/responsável/);
    await expect(
      registerMaintenance(tx, it, { ...input, cost: "11" }),
    ).rejects.toThrow(/Custo/);
    await expect(registerMaintenance(tx, teacher, input)).rejects.toThrow(
      /restrito/,
    );
    await expect(maintenanceForm(tx, teacher)).rejects.toThrow(/restrito/);
    expect((await maintenanceForm(tx, it)).devices).toHaveLength(1);
    const id = await registerMaintenance(tx, it, {
      ...input,
      blocking: undefined,
    });
    expect((await maintenanceDetail(tx, it, id))?.record.device.status).toBe(
      "AVAILABLE",
    );
  }),
);

integration(
  "painel combina os cinco filtros, inclui prazos e não expõe dados administrativos ao professor",
  () =>
    fixture(
      async (
        tx,
        { admin, it, teacher, org, input, type, cart, building, room },
      ) => {
        await registerMaintenance(tx, it, {
          ...input,
          dueAt: new Date(Date.now() + 48 * 3600000).toISOString().slice(0, 16),
        });
        const filters = stockFilters.parse({
          typeId: type.id,
          cartId: cart.id,
          buildingId: building.id,
          roomId: room.id,
          status: "MAINTENANCE",
        });
        const report = await stockReport(tx, admin, filters);
        expect(report.totals).toMatchObject({
          total: 1,
          maintenance: 1,
          available: 0,
        });
        expect(report.carts).toEqual({ count: 1, occupied: 1, capacity: 5 });
        expect(report.trend.at(-1)?.opened).toBe(1);
        expect(report.due).toBe(1);
        expect(
          (await stockReport(tx, it, { ...filters, status: "AVAILABLE" }))
            .totals.total,
        ).toBe(0);
        await expect(stockReport(tx, teacher, filters)).rejects.toThrow(
          /restrito/,
        );
        await tx.resourceType.create({
          data: { organizationId: org, name: "Privado", reservable: false },
        });
        const space = await tx.resourceType.create({
          data: { organizationId: org, name: "Laboratório", mode: "SPACE" },
        });
        await tx.reservableSpace.create({
          data: { organizationId: org, roomId: room.id, typeId: space.id },
        });
        expect(await reservableTypes(tx, teacher)).toEqual([
          { name: "Laboratório", mode: "SPACE", operational: 1, available: 1 },
          { name: "Tablet", mode: "GROUPED", operational: 0, available: 0 },
        ]);
      },
    ),
);
