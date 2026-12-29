import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, expect, test } from "vitest";
import { db } from "../src/infrastructure/db";
import { registerGoogleAccess } from "../src/application/google";
import {
  activeSession,
  authorizePage,
  contextsFor,
} from "../src/application/access";

// Tests the database policy after signature verification, not the live OAuth provider.
const local =
  new URL(process.env.DATABASE_URL || "postgres://localhost").hostname ===
  "127.0.0.1";
type Tx = Prisma.TransactionClient;
afterAll(() => db.$disconnect());
function isolated(title: string, run: (tx: Tx) => Promise<void>) {
  test.skipIf(!local)(title, async () => {
    const rollback = new Error("Descartar vínculos e auditoria de teste");
    try {
      await db.$transaction(
        async (tx) => {
          await run(tx);
          throw rollback;
        },
        { timeout: 12000, isolationLevel: "Serializable" },
      );
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
}

function identity() {
  const hd = randomUUID() + ".test";
  return {
    sub: randomUUID(),
    hd,
    email: "pessoa@" + hd,
    email_verified: true,
    name: "Docente de teste",
    picture: "https://lh3.googleusercontent.com/avatar",
  };
}

function school(tx: Tx, domain: string, autoJoin = false) {
  return tx.organization.create({
    data: {
      name: randomUUID(),
      domains: { create: { domain } },
      organizationsettings: {
        create: {
          timezone: "America/Manaus",
          advanceDays: 30,
          cancelMinutes: 60,
          simultaneousLimit: 2,
          autoJoin,
        },
      },
    },
  });
}

isolated(
  "autoriza a identidade verificada e registra login sem persistir credenciais na auditoria",
  async (tx) => {
    const profile = identity();
    const org = await school(tx, profile.hd);
    const user = await tx.user.create({
      data: { email: profile.email, name: "Pendente" },
    });
    const member = await tx.organizationMembership.create({
      data: { userId: user.id, organizationId: org.id, role: "TEACHER" },
    });
    const session = await registerGoogleAccess(tx, {
      ...profile,
      email: profile.email.toUpperCase(),
    });
    expect(session).toBeTruthy();
    expect(await activeSession(tx, session!)).toMatchObject({
      userId: user.id,
    });
    const linked = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(linked).toMatchObject({
      googleId: profile.sub,
      name: profile.name,
      image: profile.picture,
      lastLoginAt: expect.any(Date),
    });
    const logs = await tx.auditLog.findMany({
      where: { organizationId: org.id },
    });
    expect(logs).toMatchObject([
      {
        action: "Login",
        result: "SUCCESS",
        actorUserId: user.id,
        actorId: member.id,
      },
    ]);
    for (const secret of [profile.sub, profile.email, session!])
      expect(JSON.stringify(logs)).not.toContain(secret);
    await tx.user.update({ where: { id: user.id }, data: { active: false } });
    expect(await activeSession(tx, session!)).toBeNull();
    expect(await contextsFor(tx, user.id)).toEqual([]);
  },
);

isolated(
  "recusa identidade não verificada, conta inativa e ausência de vínculo",
  async (tx) => {
    const profile = identity();
    expect(await registerGoogleAccess(tx, profile)).toBeNull();
    expect(
      await tx.user.findUnique({ where: { email: profile.email } }),
    ).toBeNull();
    const user = await tx.user.create({
      data: { email: profile.email, name: profile.name },
    });
    expect(await registerGoogleAccess(tx, profile)).toBeNull();
    const org = await school(tx, profile.hd, true);
    expect(
      await registerGoogleAccess(tx, { ...profile, email_verified: false }),
    ).toBeNull();
    await tx.user.update({ where: { id: user.id }, data: { active: false } });
    expect(await registerGoogleAccess(tx, profile)).toBeNull();
    expect(await tx.authSession.count({ where: { userId: user.id } })).toBe(0);
    expect(
      await tx.organizationMembership.count({
        where: { organizationId: org.id },
      }),
    ).toBe(0);
    expect(
      await tx.auditLog.count({
        where: { actorUserId: user.id, result: "DENIED" },
      }),
    ).toBe(2);
  },
);

isolated(
  "impede substituir o identificador Google e reutilizar o mesmo identificador em outro cadastro",
  async (tx) => {
    const a = identity();
    const b = identity();
    await school(tx, a.hd, true);
    await school(tx, b.hd, true);
    expect(await registerGoogleAccess(tx, a)).toBeTruthy();
    expect(
      await registerGoogleAccess(tx, { ...a, sub: randomUUID() }),
    ).toBeNull();
    expect(await registerGoogleAccess(tx, { ...b, sub: a.sub })).toBeNull();
    expect(await tx.user.findUnique({ where: { email: b.email } })).toBeNull();
    expect(
      await tx.user.findUnique({ where: { email: a.email } }),
    ).toMatchObject({ googleId: a.sub });
  },
);

isolated(
  "ativa convite verificado na escola autorizada e respeita domínio e instituição inativa",
  async (tx) => {
    const profile = identity();
    const owner = await tx.user.create({
      data: { name: "Convidado", email: profile.email },
    });
    const org = await school(tx, profile.hd);
    const wrong = await school(tx, "other.test");
    const inactive = await school(tx, profile.hd);
    await tx.organization.update({
      where: { id: inactive.id },
      data: { active: false },
    });
    for (const school of [org, wrong, inactive]) {
      const member = await tx.organizationMembership.create({
        data: {
          userId: owner.id,
          organizationId: school.id,
          displayName: "Cadastro local",
          status: "PENDING",
          role: "IT_OPERATOR",
        },
      });
      await tx.invitation.create({
        data: { organizationId: school.id, membershipId: member.id },
      });
    }
    expect(await registerGoogleAccess(tx, profile)).toBeTruthy();
    const contexts = await contextsFor(tx, owner.id);
    expect(contexts).toMatchObject([
      { org: org.id, role: "IT_OPERATOR", acceptedAt: null },
    ]);
    const activated = await tx.organizationMembership.findUniqueOrThrow({
      where: { id: contexts[0].memberId! },
      include: { invitation: true },
    });
    expect(activated).toMatchObject({
      status: "ACTIVE",
      displayName: null,
      lastLoginAt: expect.any(Date),
      invitation: { acceptedAt: expect.any(Date) },
    });
    expect(
      await tx.organizationMembership.count({
        where: { userId: owner.id, status: "PENDING" },
      }),
    ).toBe(2);
    expect(
      await tx.auditLog.count({
        where: { actorUserId: owner.id, action: "Convite aceito" },
      }),
    ).toBe(1);
  },
);

isolated(
  "associação por domínio exige hd exato e concede exclusivamente professor",
  async (tx) => {
    const profile = identity();
    const auto = await school(tx, profile.hd, true);
    await school(tx, profile.hd, false);
    expect(
      await registerGoogleAccess(tx, { ...profile, hd: undefined }),
    ).toBeNull();
    expect(
      await registerGoogleAccess(tx, { ...profile, hd: "other." + profile.hd }),
    ).toBeNull();
    expect(
      await registerGoogleAccess(tx, {
        ...profile,
        hd: profile.hd.toUpperCase(),
        role: "SUPER_ADMIN",
        superAdmin: true,
        picture: "https://example.test/photo",
      }),
    ).toBeTruthy();
    const user = await tx.user.findUniqueOrThrow({
      where: { email: profile.email },
    });
    expect(user).toMatchObject({ superAdmin: false, image: null });
    expect(await contextsFor(tx, user.id)).toMatchObject([
      { org: auto.id, role: "TEACHER" },
    ]);
    for (const status of ["BLOCKED", "INACTIVE"] as const) {
      await tx.organizationMembership.updateMany({
        where: { userId: user.id, organizationId: auto.id },
        data: { status },
      });
      expect(await registerGoogleAccess(tx, profile)).toBeNull();
      expect(await contextsFor(tx, user.id)).toEqual([]);
    }
  },
);

isolated(
  "troca de instituição mantém permissões independentes e revalida bloqueio",
  async (tx) => {
    const profile = identity();
    const a = await school(tx, profile.hd),
      b = await school(tx, profile.hd, true);
    const user = await tx.user.create({
      data: { name: profile.name, email: profile.email },
    });
    const membership = await tx.organizationMembership.create({
      data: { organizationId: a.id, userId: user.id, role: "ADMIN" },
    });
    const sid = await registerGoogleAccess(tx, profile);
    expect(sid).toBeTruthy();
    const live = await activeSession(tx, sid!);
    const contexts = await contextsFor(tx, live!.userId);
    expect(contexts.length).toBe(2);
    expect(authorizePage(contexts, a.id, "pessoas")?.role).toBe("ADMIN");
    expect(authorizePage(contexts, b.id, "inicio")?.role).toBe("TEACHER");
    expect(authorizePage(contexts, b.id, "pessoas")).toBeNull();
    expect(authorizePage(contexts, "global", "inicio")).toBeNull();
    expect(authorizePage(contexts, randomUUID(), "inicio")).toBeNull();
    await tx.organizationMembership.update({
      where: { id: membership.id },
      data: { status: "BLOCKED" },
    });
    expect(await contextsFor(tx, user.id)).toMatchObject([
      { org: b.id, role: "TEACHER" },
    ]);
  },
);

isolated("valida expiração e revogação da sessão no banco", async (tx) => {
  const profile = identity();
  await school(tx, profile.hd, true);
  const first = await registerGoogleAccess(tx, profile);
  const second = await registerGoogleAccess(tx, profile);
  expect(first).not.toBe(second);
  await tx.authSession.update({
    where: { id: first! },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  expect(await activeSession(tx, first!)).toBeNull();
  expect(await activeSession(tx, second!)).toMatchObject({ id: second });
  await tx.authSession.update({
    where: { id: second! },
    data: { revokedAt: new Date() },
  });
  expect(await activeSession(tx, second!)).toBeNull();
});
