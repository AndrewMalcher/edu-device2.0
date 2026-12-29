import { Prisma, type OrganizationMembership } from "@prisma/client";
import type { Context } from "./access";
import { audit, InputError } from "./secure";
import { ensureAdmin } from "./admin-guard";
import { accessChange, type UserFilters } from "../domain/users";
import { allowedDomain, permits } from "../domain/access";

type Transaction = Prisma.TransactionClient;
type MailJob = {
  invitationId: string;
  organizationId: string;
  recipient: string;
};
type Change = { message: string; mail?: MailJob };

function guardScope(ctx: Context, organizationId?: string) {
  if (!permits(ctx, "pessoas"))
    throw new InputError("Acesso restrito à gestão de usuários.");
  if (ctx.org === "global" && permits(ctx, "administradores")) return;
  if (!organizationId || ctx.org !== organizationId || !ctx.memberId)
    throw new InputError("Acesso restrito à instituição autorizada.");
}

// Supplied by mutate after authenticating, reloading RBAC and starting a serializable transaction.
export async function manageMembership(
  tx: Transaction,
  ctx: Context,
  data: unknown,
): Promise<Change> {
  const parsed = accessChange.safeParse(data);
  if (!parsed.success)
    throw new InputError(
      "Confira os dados, o perfil e a instituição selecionada.",
    );
  const input = parsed.data;
  const { organizationId } = input;
  guardScope(ctx, organizationId);
  const org = await tx.organization.findUnique({
    where: { id: organizationId },
    select: { domains: { select: { domain: true } } },
  });
  if (!org) throw new InputError("Instituição indisponível.");
  const checkEmail = (email: string) => {
    if (!allowedDomain(email, org.domains))
      throw new InputError(
        "O domínio deste e-mail não está autorizado nesta instituição.",
      );
  };
  const target = "Vínculo";
  if (input.operation === "invite") {
    checkEmail(input.email);
    if (ctx.email.toLowerCase() === input.email)
      throw new InputError("Você não pode alterar o próprio acesso.");
    // Never mutate a shared Google identity. A pending name belongs only to this membership.
    await tx.$queryRaw`SELECT set_config('edudevice.invitee',${input.email},true)`;
    const user = await tx.user.upsert({
      where: { email: input.email },
      create: { email: input.email, name: input.email.split("@")[0] },
      update: {},
      select: { id: true },
    });
    await tx.$queryRaw`SELECT set_config('edudevice.invitee','',true)`;
    if (user.id === ctx.userId)
      throw new InputError("Você não pode alterar o próprio acesso.");
    const linked = await tx.organizationMembership.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      select: { id: true },
    });
    if (linked)
      throw new InputError(
        "Este e-mail já possui vínculo. Altere o acesso na lista de usuários.",
      );
    const membership = await tx.organizationMembership.create({
      data: {
        organizationId,
        userId: user.id,
        displayName: input.name,
        status: "PENDING",
        role: input.role,
      },
    });
    const invitation = await tx.invitation.create({
      data: { organizationId, membershipId: membership.id },
    });
    await audit(tx, ctx, {
      organizationId,
      target,
      targetId: membership.id,
      action: "Cadastro de usuário",
      after: { role: input.role, status: "PENDING" },
    });
    return {
      message: "Cadastro pendente. O acesso será ativado ao entrar com Google.",
      mail: {
        invitationId: invitation.id,
        organizationId,
        recipient: input.email,
      },
    };
  }

  const where = {
    organizationId_id: { organizationId, id: input.membershipId },
  };
  const member = await tx.organizationMembership.findUnique({
    where,
    include: { user: { select: { email: true } }, invitation: true },
  });
  if (!member) throw new InputError("Vínculo não encontrado na instituição.");
  if (member.userId === ctx.userId)
    throw new InputError("Você não pode alterar o próprio acesso.");
  if (input.operation === "resend") {
    checkEmail(member.user.email);
    const invite = member.invitation;
    if (member.status !== "PENDING" || !invite || invite.acceptedAt)
      throw new InputError("Não há convite pendente para esse usuário.");
    if (invite.sentAt && Date.now() - invite.sentAt.getTime() < 60000)
      throw new InputError("Aguarde um minuto entre os envios.");
    await audit(tx, ctx, {
      organizationId,
      target: "Convite",
      targetId: invite.id,
      action: "Solicitação de reenvio",
    });
    return {
      message: "Reenvio solicitado.",
      mail: {
        invitationId: invite.id,
        organizationId,
        recipient: member.user.email,
      },
    };
  }

  if (input.version !== member.updatedAt.toISOString())
    throw new InputError("O vínculo mudou. Atualize a página e tente de novo.");
  const before = { role: member.role, status: member.status };
  const after = { role: input.role, status: input.status };
  if (after.status === "ACTIVE" || after.status === "PENDING")
    checkEmail(member.user.email);
  if (after.status === "PENDING" && before.status !== "PENDING")
    throw new InputError("Somente novos convites podem ficar pendentes.");
  if (before.role === after.role && before.status === after.status)
    throw new InputError("Escolha um novo perfil ou status.");
  await tx.organizationMembership.update({ where, data: after });
  if (
    before.status === "ACTIVE" &&
    before.role === "ADMIN" &&
    (after.role !== "ADMIN" || after.status !== "ACTIVE")
  ) {
    await ensureAdmin(tx, organizationId);
  }
  await audit(tx, ctx, {
    organizationId,
    target,
    targetId: member.id,
    action:
      before.role !== after.role
        ? "Alteração de perfil"
        : "Alteração de status",
    before,
    after,
  });
  return { message: "Acesso atualizado." };
}

type Row = Pick<
  OrganizationMembership,
  | "id"
  | "organizationId"
  | "role"
  | "status"
  | "lastLoginAt"
  | "createdAt"
  | "updatedAt"
  | "userId"
> & {
  image: string | null;
  email: string;
  name: string;
  organizationName: string;
};

export const pageSize = 12;

export async function listUsers(
  tx: Transaction,
  ctx: Context,
  filters: UserFilters,
  adminsOnly: boolean,
) {
  const { q, sort, direction, p, status } = filters;
  const organizationId = ctx.org === "global" ? filters.tenant : ctx.org;
  guardScope(ctx, organizationId);
  if (adminsOnly && ctx.org !== "global")
    throw new InputError("Acesso restrito à plataforma.");
  const role = adminsOnly ? "ADMIN" : filters.role;
  // A display name supplied by another institution cannot affect search or ordering.
  const name = Prisma.sql`COALESCE(m."displayName",u.name)`;
  const sortColumn = {
    name,
    email: Prisma.sql`u.email`,
    organization: Prisma.sql`o.name`,
    role: Prisma.sql`m.role`,
    status: Prisma.sql`m.status`,
    createdAt: Prisma.sql`m."createdAt"`,
    lastLoginAt: Prisma.sql`m."lastLoginAt"`,
  }[sort];
  const parts: Prisma.Sql[] = [];
  if (organizationId)
    parts.push(Prisma.sql`m."organizationId"=${organizationId}`);
  if (role) parts.push(Prisma.sql`m.role::text=${role}`);
  if (status) parts.push(Prisma.sql`m.status::text=${status}`);
  if (q)
    parts.push(
      Prisma.sql`(strpos(lower(${name}),lower(${q}))>0 OR strpos(lower(u.email),lower(${q}))>0)`,
    );
  const from = Prisma.sql`
  FROM "OrganizationMembership" m
  JOIN "User" u ON u.id=m."userId"
  JOIN "Organization" o ON o.id=m."organizationId"
  ${parts.length ? Prisma.sql`WHERE ${Prisma.join(parts, " AND ")}` : Prisma.empty}
 `;
  const [summary] = await tx.$queryRaw<
    { total: number }[]
  >`SELECT COUNT(*)::int AS total ${from}`;
  const pages = Math.max(1, Math.ceil(summary.total / pageSize));
  const page = Math.min(p, pages);
  const rows = await tx.$queryRaw<Row[]>`
 SELECT m.id,m."organizationId",m."userId",m.role::text,m.status::text,m."createdAt",m."updatedAt",m."lastLoginAt",
 ${name} AS name,u.email,o.name AS "organizationName",
 CASE WHEN m."displayName" IS NULL THEN u.image END AS image
 ${from}
 ORDER BY ${sortColumn} ${direction === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`} NULLS LAST, m.id
 OFFSET ${(page - 1) * pageSize} LIMIT ${pageSize}
 `;
  return { rows, total: summary.total, pages, page };
}
