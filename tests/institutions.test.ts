import "dotenv/config";
import { randomUUID } from "node:crypto";
import { test, expect, afterAll } from "vitest";
import { db } from "../src/infrastructure/db";
import {
  cnpj,
  domainList,
  timezone,
  logo,
  institutionSchema,
} from "../src/domain/institutions";
import { contextsFor } from "../src/application/access";
import {
  saveDefaults,
  saveInstitution,
  setInstitutionStatus,
  getInstitution,
} from "../src/application/institutions";

const data = {
  name: "Colégio do Norte",
  shortName: "CN",
  cnpj: "12.ABC.345/01DE-35",
  contactEmail: "contato@escola.test",
  phone: "+55 92 3000-0000",
  address: "Rua das Flores, 01",
  domains: "escola.test,escola.test",
  timezone: "America/Manaus",
  logoUrl: "https://escola.test/logo.png",
  color: "#356df2",
  adminName: "Administrador local",
};

test("normaliza e valida CNPJ numérico e alfanumérico", () => {
  expect(cnpj.parse(data.cnpj)).toBe("12ABC34501DE35");
  expect(cnpj.parse("11.222.333/0001-81")).toBe("11222333000181");
  for (const invalid of ["00000000000000", "12ABC34501DE36", "11222333000188"])
    expect(cnpj.safeParse(invalid).success).toBe(false);
});

test("valida IANA, logotipo HTTPS e lista de domínios exatos", () => {
  expect(timezone.safeParse("America/Manaus").success).toBe(true);
  for (const invalid of ["+02:00", "Por/aqui", "EST"])
    expect(timezone.safeParse(invalid).success).toBe(false);
  for (const invalid of [
    "javascript:alert(1)",
    "data:,teste",
    "https://a:b@test.example",
  ])
    expect(logo.safeParse(invalid).success).toBe(false);
  expect(domainList.parse("ESCOLA.test; escola.test")).toEqual(["escola.test"]);
  expect(domainList.safeParse("*.test").success).toBe(false);
});

test("vínculo automático exige confirmação e domínio institucional", () => {
  const input = { ...data, autoJoin: "on" };
  expect(institutionSchema.safeParse(input).success).toBe(false);
  expect(
    institutionSchema.safeParse({ ...input, verified: "on" }).success,
  ).toBe(true);
  for (const domains of ["", "gmail.com"])
    expect(
      institutionSchema.safeParse({ ...input, verified: "on", domains })
        .success,
    ).toBe(false);
});

function form(values: Record<string, string>) {
  const fields = new FormData();
  for (const [key, value] of Object.entries(values)) fields.set(key, value);
  return fields;
}

function uniqueCnpj() {
  const base = randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  for (let digits = 0; digits < 100; digits++) {
    const candidate = base + String(digits).padStart(2, "0");
    if (cnpj.safeParse(candidate).success) return candidate;
  }
  throw new Error("CNPJ inválido na preparação do teste.");
}

const local =
  process.env.DATABASE_URL &&
  ["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  );
afterAll(() => db.$disconnect());

test.skipIf(!local)(
  "gestão global transacional, administrador, domínios, isolamento e auditoria",
  async () => {
    const rollback = new Error("Desfazer cadastros de teste");
    await expect(
      db.$transaction(
        async (tx) => {
          const adminEmail = randomUUID() + "@escola.test";
          const root = await tx.user.create({
            data: {
              email: randomUUID() + "@rede.test",
              name: "Global",
              superAdmin: true,
              acceptedAt: new Date(),
            },
          });
          const [ctx] = await contextsFor(tx, root.id);
          await saveDefaults(
            tx,
            ctx,
            form({
              defaultAdvanceDays: "14",
              defaultCancelMinutes: "20",
              defaultTimezone: "America/Manaus",
              defaultSimultaneousLimit: "2",
            }),
          );
          const fixture = { ...data, adminEmail, cnpj: uniqueCnpj() };
          await expect(
            saveInstitution(tx, { ...ctx, permissions: [] }, form(fixture)),
          ).rejects.toThrow(/global/);
          await saveInstitution(tx, ctx, form(fixture));
          await expect(saveInstitution(tx, ctx, form(fixture))).rejects.toThrow(
            /CNPJ/,
          );
          const org = await tx.organization.findUniqueOrThrow({
            where: { cnpj: fixture.cnpj },
            include: {
              organizationmembership: true,
              organizationsettings: true,
            },
          });
          expect(org.organizationsettings?.advanceDays).toBe(14);
          expect(org.organizationmembership).toMatchObject([
            { role: "ADMIN", status: "ACTIVE" },
          ]);
          const [tenantAdmin] = await contextsFor(
            tx,
            org.organizationmembership[0].userId,
          );
          await expect(
            setInstitutionStatus(tx, tenantAdmin, org.id, false),
          ).rejects.toThrow(/global/);
          await setInstitutionStatus(tx, ctx, org.id, false);
          expect(await contextsFor(tx, tenantAdmin.userId)).toHaveLength(0);
          await setInstitutionStatus(tx, ctx, org.id, true);
          const current = await getInstitution(tx, org.id);
          const update = form({
            ...fixture,
            version: current!.updatedAt.toISOString(),
            shortName: "CN2",
            domains: "",
          });
          await saveInstitution(tx, ctx, update, org.id);
          const next = await getInstitution(tx, org.id);
          expect(next?.shortName).toBe("CN2");
          expect(next?.domains).toHaveLength(0);
          const logs = await tx.auditLog.findMany({
            where: { organizationId: org.id, actorUserId: ctx.userId },
          });
          expect(logs).toHaveLength(5);
          expect(JSON.stringify(logs)).not.toContain(adminEmail);
          update.set("version", next!.updatedAt.toISOString());
          update.set("domains", "outra.test");
          await expect(
            saveInstitution(tx, ctx, update, org.id),
          ).rejects.toThrow(/administrador/i);
          throw rollback;
        },
        { timeout: 15000 },
      ),
    ).rejects.toBe(rollback);
  },
  20000,
);
