import "dotenv/config";
import { test, afterAll, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "../src/infrastructure/db";
import { scope } from "../src/application/dashboard";
afterAll(() => db.$disconnect());
test("professor consulta suas reservas e operador consulta a instituição", () => {
  expect(scope("escola", "m", "TEACHER")).toEqual({
    organizationId: "escola",
    teacherId: "m",
  });
  expect(scope("escola", "m", "IT_OPERATOR")).toEqual({
    organizationId: "escola",
  });
});
const local =
  new URL(process.env.DATABASE_URL || "postgres://localhost").hostname ===
  "127.0.0.1";
test.skipIf(!local)(
  "banco recusa chaves de instituições diferentes",
  async () => {
    await expect(
      db.$transaction(async (tx) => {
        const a = await tx.organization.create({ data: { name: "A" } });
        const b = await tx.organization.create({ data: { name: "B" } });
        const user = await tx.user.create({
          data: { email: randomUUID() + "@test.invalid", name: "Teste" },
        });
        const x = await tx.organizationMembership.create({
          data: { userId: user.id, organizationId: a.id, role: "TEACHER" },
        });
        await tx.notification.create({
          data: { organizationId: b.id, recipientId: x.id, message: "Teste" },
        });
        throw Error("Falha de isolamento");
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  },
);
