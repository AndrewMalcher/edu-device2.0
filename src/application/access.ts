import type { Prisma, Role } from "@prisma/client";
import { allowedDomain, permits } from "../domain/access";
export type Context = {
  org: string;
  role: Role;
  userId: string;
  memberId: string | null;
  name: string;
  email: string;
  image: string | null;
  organizationName: string;
  timezone: string;
  logoUrl: string | null;
  color: string | null;
  createdAt: Date;
  lastLoginAt: Date | null;
  theme: string;
  notifications: boolean;
  acceptedAt: Date | null;
  permissions: string[];
};
// Never return Prisma objects with credentials or unrelated memberships to client components.
export async function contextsFor(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<Context[]> {
  const user = await tx.user.findFirst({
    where: { id: userId, active: true },
    include: {
      organizationmembershipuser: {
        where: { status: "ACTIVE", organization: { active: true } },
        include: {
          organization: {
            include: { domains: true, organizationsettings: true },
          },
          definition: { include: { grants: true } },
        },
        orderBy: { id: "asc" },
      },
    },
  });
  if (!user) return [];
  const { name, email, image, theme, notifications } = user;
  const common = { name, email, image, theme, notifications, userId };
  const contexts: Context[] = [];
  if (user.superAdmin) {
    const grants = await tx.rolePermission.findMany({
      where: { role: "SUPER_ADMIN" },
    });
    contexts.push({
      ...common,
      org: "global",
      role: "SUPER_ADMIN",
      memberId: null,
      organizationName: "EduDevice",
      timezone: "UTC",
      logoUrl: null,
      color: null,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      acceptedAt: user.acceptedAt,
      permissions: grants.map((g) => g.permission),
    });
  }
  for (const m of user.organizationmembershipuser) {
    const { domains, organizationsettings, logoUrl, color } = m.organization;
    if (
      !organizationsettings ||
      !allowedDomain(email, domains) ||
      m.role === "SUPER_ADMIN"
    )
      continue;
    contexts.push({
      ...common,
      org: m.organizationId,
      role: m.role,
      memberId: m.id,
      organizationName: m.organization.name,
      timezone: organizationsettings.timezone,
      logoUrl,
      color,
      createdAt: m.createdAt,
      lastLoginAt: m.lastLoginAt,
      acceptedAt: m.acceptedAt,
      permissions: m.definition.grants.map((g) => g.permission),
    });
  }
  return contexts;
}
export function authorizePage(
  contexts: Context[],
  org: string | undefined,
  page: string,
) {
  const ctx =
    org === undefined ? contexts[0] : contexts.find((x) => x.org === org);
  return ctx && permits(ctx, page) ? ctx : null;
}
export async function activeSession(tx: Prisma.TransactionClient, id: string) {
  return tx.authSession.findFirst({
    where: {
      id,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { active: true, googleId: { not: null } },
    },
    select: { userId: true, id: true },
  });
}
