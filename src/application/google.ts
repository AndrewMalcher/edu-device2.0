import { setScope } from "../infrastructure/scope";
import { z } from "zod";
import { db } from "../infrastructure/db";
import { allowedDomain } from "../domain/access";
import { contextsFor } from "./access";
import { denied, withinLimit, type Tx } from "./secure";
export const maxAge = 8 * 60 * 60;
const claims = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().trim().toLowerCase().email().max(254),
  email_verified: z.literal(true),
  name: z.string().trim().min(1).max(200).optional(),
  picture: z.string().max(2048).optional(),
  hd: z.string().toLowerCase().optional(),
});
function googlePicture(value?: string) {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" &&
    url.hostname.endsWith(".googleusercontent.com")
    ? url.href
    : null;
}
// Only called with claims from Auth.js after Google OIDC verification.
export async function registerGoogleAccess(tx: Tx, raw: unknown) {
  const parsed = claims.safeParse(raw);
  const reject = async (userId?: string) => {
    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "Acesso recusado",
        target: "Sessão",
        result: "DENIED",
      },
    });
    return null;
  };
  if (!parsed.success) return reject();
  const { email, sub, name, picture, hd } = parsed.data;
  const existing = await tx.user.findUnique({ where: { email } });
  if (
    existing &&
    (!existing.active || (existing.googleId && existing.googleId !== sub))
  )
    return reject(existing.id);
  const bound = await tx.user.findUnique({
    where: { googleId: sub },
    select: { id: true },
  });
  if (bound && bound.id !== existing?.id) return reject(bound.id);
  const domain = email.split("@")[1];
  const automatic =
    hd === domain
      ? await tx.organization.findMany({
          where: {
            active: true,
            domains: { some: { domain } },
            organizationsettings: { autoJoin: true },
          },
          select: { id: true },
        })
      : [];
  if (!existing && !automatic.length) return reject();
  const user =
    existing ??
    (await tx.user.create({ data: { email, name: name || email } }));
  for (const org of automatic) {
    const key = { userId: user.id, organizationId: org.id };
    // Never revive an inactive or blocked membership by matching its domain.
    if (
      await tx.organizationMembership.findUnique({
        where: { organizationId_userId: key },
      })
    )
      continue;
    const member = await tx.organizationMembership.create({
      data: { ...key, role: "TEACHER" },
    });
    await tx.auditLog.create({
      data: {
        organizationId: org.id,
        actorUserId: user.id,
        actorId: member.id,
        action: "Cadastro por domínio",
        target: "Vínculo",
        targetId: member.id,
        after: { role: member.role, status: member.status },
      },
    });
  }
  const pending = await tx.organizationMembership.findMany({
    where: {
      userId: user.id,
      status: "PENDING",
      organization: { active: true },
      invitation: { acceptedAt: null },
    },
    include: {
      organization: { include: { domains: true, organizationsettings: true } },
    },
  });
  const now = new Date();
  for (const m of pending) {
    if (
      !m.organization.organizationsettings ||
      !allowedDomain(email, m.organization.domains)
    )
      continue;
    await tx.organizationMembership.update({
      where: { id: m.id },
      data: { status: "ACTIVE", invitation: { update: { acceptedAt: now } } },
    });
    await tx.auditLog.create({
      data: {
        organizationId: m.organizationId,
        actorId: m.id,
        actorUserId: user.id,
        action: "Convite aceito",
        target: "Vínculo",
        targetId: m.id,
        before: { status: "PENDING" },
        after: { status: "ACTIVE" },
      },
    });
  }
  const contexts = await contextsFor(tx, user.id);
  if (!contexts.length) return reject(user.id);
  await tx.user.update({
    where: { id: user.id },
    data: {
      googleId: sub,
      name: name || user.name,
      image: googlePicture(picture),
      lastLoginAt: now,
    },
  });
  const session = await tx.authSession.create({
    data: {
      userId: user.id,
      expiresAt: new Date(now.getTime() + maxAge * 1000),
    },
  });
  for (const ctx of contexts) {
    if (ctx.memberId)
      await tx.invitation.updateMany({
        where: {
          membershipId: ctx.memberId,
          organizationId: ctx.org,
          acceptedAt: null,
        },
        data: { acceptedAt: now },
      });
    if (ctx.memberId)
      await tx.organizationMembership.update({
        where: { id: ctx.memberId },
        data: { lastLoginAt: now, displayName: null },
      });
    await tx.auditLog.create({
      data: {
        organizationId: ctx.memberId ? ctx.org : null,
        actorId: ctx.memberId,
        actorUserId: user.id,
        action: "Login",
        target: "Usuário",
        targetId: user.id,
      },
    });
  }
  return session.id;
}
export async function googleAccess(profile: unknown) {
  const data = claims.safeParse(profile);
  if (!data.success || !(await withinLimit("google", data.data.email, 10))) {
    await denied(null, "Acesso recusado", "Sessão");
    return null;
  }
  return db.$transaction(
    async (tx) => {
      await setScope(tx, "global");
      return registerGoogleAccess(tx, data.data);
    },
    { isolationLevel: "Serializable", timeout: 10000 },
  );
}
export async function revokeSession(id: string) {
  await db.authSession.updateMany({
    where: { id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
