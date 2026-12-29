import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, expect, test } from "vitest";
import {
  bootstrapInput,
  BootstrapError,
  provisionFirstAdmin,
} from "../src/application/bootstrap";
import { db } from "../src/infrastructure/db";

test("cadastro inicial exige identificação e normaliza o e-mail", () => {
  expect(() => bootstrapInput({})).toThrow(BootstrapError);
  expect(() =>
    bootstrapInput({
      BOOTSTRAP_ADMIN_EMAIL: "invalido",
      BOOTSTRAP_ADMIN_NAME: "Conta",
    }),
  ).toThrow(BootstrapError);
  expect(
    bootstrapInput({
      BOOTSTRAP_ADMIN_EMAIL: "  Gestor@Exemplo.test ",
      BOOTSTRAP_ADMIN_NAME: " Gestor ",
    }),
  ).toEqual({ email: "gestor@exemplo.test", name: "Gestor" });
});

const local =
  process.env.DATABASE_URL &&
  ["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  );
afterAll(() => db.$disconnect());

test.skipIf(!local)(
  "cadastro global único, auditado e sem promoção, credencial ou sessão",
  async () => {
    const rollback = new Error("Desfazer o cadastro de teste");
    const account = {
      email: randomUUID() + "@exemplo.test",
      name: "Responsável",
    };
    await expect(
      db.$transaction(
        async (tx) => {
          if (await tx.user.count({ where: { superAdmin: true } })) {
            await expect(provisionFirstAdmin(tx, account)).rejects.toThrow(
              /Já existe/,
            );
            throw rollback;
          }
          const existing = await tx.user.create({
            data: { name: "Usuário", email: randomUUID() + "@exemplo.test" },
          });
          await expect(provisionFirstAdmin(tx, existing)).rejects.toThrow(
            /já está cadastrado/,
          );
          expect(
            (await tx.user.findUniqueOrThrow({ where: { id: existing.id } }))
              .superAdmin,
          ).toBe(false);
          const id = await provisionFirstAdmin(tx, account);
          const created = await tx.user.findUniqueOrThrow({
            where: { id },
            include: { sessions: true },
          });
          expect(created).toMatchObject({
            superAdmin: true,
            googleId: null,
            acceptedAt: null,
            sessions: [],
          });
          const event = await tx.auditLog.findFirstOrThrow({
            where: { targetId: id },
          });
          expect(event).toMatchObject({
            result: "SUCCESS",
            actorUserId: null,
            after: { role: "SUPER_ADMIN" },
          });
          expect(JSON.stringify(event)).not.toContain(account.email);
          await tx.user.update({ where: { id }, data: { active: false } });
          await expect(
            provisionFirstAdmin(tx, {
              ...account,
              email: randomUUID() + "@exemplo.test",
            }),
          ).rejects.toThrow(/Já existe/);
          throw rollback;
        },
        { isolationLevel: "ReadCommitted" },
      ),
    ).rejects.toBe(rollback);
    expect(
      await db.user.findUnique({ where: { email: account.email } }),
    ).toBeNull();
  },
);
