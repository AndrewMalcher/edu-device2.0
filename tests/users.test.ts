import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, expect, test } from "vitest";
import { db } from "../src/infrastructure/db";
import { contextsFor } from "../src/application/access";
import { listUsers, manageMembership } from "../src/application/users";
import { accessChange, userFilters } from "../src/domain/users";

afterAll(() => db.$disconnect());

const local =
  new URL(process.env.DATABASE_URL || "postgres://localhost").hostname ===
  "127.0.0.1";
const integration = test.skipIf(!local);

async function records(tx: Prisma.TransactionClient) {
  const settings = {
    timezone: "America/Manaus",
    advanceDays: 7,
    cancelMinutes: 30,
    simultaneousLimit: 1,
  };
  const school = () =>
    tx.organization.create({
      data: {
        name: randomUUID(),
        organizationsettings: { create: settings },
        domains: { create: { domain: "campus.test" } },
      },
    });
  const identity = (superAdmin = false) =>
    tx.user.create({
      data: {
        name: randomUUID(),
        email: randomUUID() + "@campus.test",
        superAdmin,
        acceptedAt: new Date(),
      },
    });
  const first = await school(),
    other = await school();
  const admin = await identity(),
    teacher = await identity(),
    superAdmin = await identity(true);
  const manager = await tx.organizationMembership.create({
    data: {
      organizationId: first.id,
      role: "ADMIN",
      userId: admin.id,
      acceptedAt: new Date(),
    },
  });
  const tutor = await tx.organizationMembership.create({
    data: {
      organizationId: first.id,
      role: "TEACHER",
      userId: teacher.id,
      acceptedAt: new Date(),
    },
  });
  const outsider = await tx.organizationMembership.create({
    data: {
      organizationId: other.id,
      role: "ADMIN",
      userId: teacher.id,
      acceptedAt: new Date(),
    },
  });
  const [ctx] = await contextsFor(tx, admin.id);
  const [global] = await contextsFor(tx, superAdmin.id);
  const all = await contextsFor(tx, teacher.id);
  const restricted = all.find((c) => c.org === first.id)!;
  return {
    ctx,
    global,
    first,
    other,
    manager,
    tutor,
    outsider,
    teacher,
    restricted,
  };
}

async function isolated(
  check: (
    tx: Prisma.TransactionClient,
    fixture: Awaited<ReturnType<typeof records>>,
  ) => Promise<void>,
) {
  const discard = new Error("Descartar dados de teste");
  try {
    await db.$transaction(
      async (tx) => {
        await check(tx, await records(tx));
        throw discard;
      },
      { timeout: 12000 },
    );
  } catch (error) {
    if (error !== discard) throw error;
  }
}

test("o formulário nunca concede SUPER_ADMIN", () => {
  expect(
    accessChange.safeParse({
      operation: "invite",
      organizationId: "escola",
      name: "Teste",
      email: "teste@campus.test",
      role: "SUPER_ADMIN",
    }).success,
  ).toBe(false);
});

integration("lista e alterações respeitam a instituição e o perfil", () =>
  isolated(async (tx, { ctx, other, first, tutor, outsider, restricted }) => {
    const filters = userFilters.parse({ tenant: other.id });
    const page = await listUsers(tx, ctx, filters, false);
    expect(page.total).toBe(2);
    expect(page.rows.every((r) => r.organizationId === first.id)).toBe(true);
    await expect(listUsers(tx, restricted, filters, false)).rejects.toThrow(
      "Acesso restrito",
    );
    const change = {
      operation: "edit",
      organizationId: other.id,
      membershipId: outsider.id,
      version: outsider.updatedAt.toISOString(),
      status: "ACTIVE",
      role: "TEACHER",
    };
    await expect(manageMembership(tx, ctx, change)).rejects.toThrow(
      "Acesso restrito",
    );
    await expect(
      manageMembership(tx, ctx, { ...change, organizationId: first.id }),
    ).rejects.toThrow("Vínculo não encontrado");
    await expect(
      manageMembership(tx, restricted, {
        ...change,
        organizationId: first.id,
        membershipId: tutor.id,
      }),
    ).rejects.toThrow("Acesso restrito");
    expect(
      (
        await tx.organizationMembership.findUniqueOrThrow({
          where: { id: outsider.id },
        })
      ).role,
    ).toBe("ADMIN");
  }),
);

integration(
  "nem o próprio perfil nem o último administrador podem ser removidos",
  () =>
    isolated(async (tx, { ctx, global, first, manager }) => {
      const change = {
        operation: "edit",
        organizationId: first.id,
        membershipId: manager.id,
        version: manager.updatedAt.toISOString(),
        status: "BLOCKED",
        role: "ADMIN",
      };
      await expect(manageMembership(tx, ctx, change)).rejects.toThrow(
        "próprio acesso",
      );
      await expect(manageMembership(tx, global, change)).rejects.toThrow(
        /administrador/i,
      );
    }),
);

integration(
  "alteração de acesso preserva vínculo independente e registra antes e depois",
  () =>
    isolated(async (tx, { ctx, first, tutor, outsider }) => {
      const change = {
        operation: "edit",
        organizationId: first.id,
        membershipId: tutor.id,
        version: tutor.updatedAt.toISOString(),
        role: "IT_OPERATOR",
        status: "INACTIVE",
      };
      await expect(
        manageMembership(tx, ctx, { ...change, role: "SUPER_ADMIN" }),
      ).rejects.toThrow();
      await manageMembership(tx, ctx, change);
      const audit = await tx.auditLog.findFirstOrThrow({
        where: { organizationId: first.id, targetId: tutor.id },
      });
      expect(audit.before).toEqual({ role: "TEACHER", status: "ACTIVE" });
      expect(audit.after).toEqual({ role: "IT_OPERATOR", status: "INACTIVE" });
      const authorized = await contextsFor(tx, tutor.userId);
      expect(authorized.map((c) => c.org)).toEqual([outsider.organizationId]);
    }),
);

integration(
  "convite exige domínio autorizado e não expõe a identidade de outro vínculo",
  () =>
    isolated(async (tx, { ctx, first }) => {
      const invite = {
        operation: "invite",
        organizationId: first.id,
        name: "Nome no convite",
        email: "nome@outra.test",
        role: "TEACHER",
      };
      await expect(manageMembership(tx, ctx, invite)).rejects.toThrow(
        "domínio",
      );
      const existing = await tx.user.create({
        data: {
          name: "Perfil particular",
          email: randomUUID() + "@campus.test",
          image: "https://example.org/avatar.jpg",
        },
      });
      const data = { ...invite, email: existing.email };
      const result = await manageMembership(tx, ctx, data);
      expect(result.mail?.recipient).toBe(existing.email);
      await expect(manageMembership(tx, ctx, data)).rejects.toThrow(
        "possui vínculo",
      );
      const listing = await listUsers(
        tx,
        ctx,
        userFilters.parse({ q: "convite" }),
        false,
      );
      expect(listing.rows).toMatchObject([
        { name: data.name, image: null, status: "PENDING", role: "TEACHER" },
      ]);
      expect(
        (
          await listUsers(
            tx,
            ctx,
            userFilters.parse({ q: existing.name }),
            false,
          )
        ).total,
      ).toBe(0);
      expect(
        (await tx.user.findUniqueOrThrow({ where: { id: existing.id } })).name,
      ).toBe(existing.name);
    }),
);
integration(
  "filtros, ordem, paginação e administração global não misturam instituições",
  () =>
    isolated(async (tx, { global, first, other }) => {
      for (let i = 0; i < 13; i++) {
        await manageMembership(tx, global, {
          operation: "invite",
          organizationId: first.id,
          name: "Teste " + String(i).padStart(2, "0"),
          email: randomUUID() + "@campus.test",
          role: "IT_OPERATOR",
        });
      }
      const f = userFilters.parse({
        q: "TESTE",
        tenant: first.id,
        status: "PENDING",
        role: "IT_OPERATOR",
        direction: "desc",
        sort: "name",
        p: 2,
      });
      const page = await listUsers(tx, global, f, false);
      expect(page).toMatchObject({
        total: 13,
        pages: 2,
        page: 2,
        rows: [{ name: "Teste 00" }],
      });
      expect(
        (await listUsers(tx, global, { ...f, tenant: other.id }, false)).total,
      ).toBe(0);
      const admins = await listUsers(
        tx,
        global,
        userFilters.parse({ tenant: first.id }),
        true,
      );
      expect(admins.rows.map((row) => row.role)).toEqual(["ADMIN"]);
    }),
);
