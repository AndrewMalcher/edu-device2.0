import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import {
  defaults,
  globalSchema,
  institutionSchema,
  initialAdminSchema,
} from "../domain/institutions";
import { allowedDomain, permits } from "../domain/access";
import type { Context } from "./access";
import { audit, InputError } from "./secure";
import { ensureAdmin } from "./admin-guard";

type Tx = Prisma.TransactionClient;

const include = {
  domains: { select: { domain: true } },
  organizationsettings: true,
} as const;
export type Institution = Prisma.OrganizationGetPayload<{
  include: typeof include;
}>;

function parse<T>(schema: z.ZodType<T>, form: FormData) {
  const result = schema.safeParse(Object.fromEntries(form));
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new InputError(
    issue.code === "custom"
      ? issue.message
      : "Confira os campos obrigatórios e os formatos informados.",
  );
}

function snapshot(data: Institution) {
  return {
    name: data.name,
    shortName: data.shortName,
    active: data.active,
    color: data.color,
    hasLogo: Boolean(data.logoUrl),
    timezone: data.organizationsettings?.timezone ?? null,
    autoJoin: data.organizationsettings?.autoJoin ?? false,
    domains: data.domains.map((d) => d.domain).sort(),
  };
}

export function canAccessPlatform(ctx: Context, page: string) {
  return (
    ctx.org === "global" && ctx.role === "SUPER_ADMIN" && permits(ctx, page)
  );
}

function globalScope(ctx: Context, page = "instituicoes") {
  if (!canAccessPlatform(ctx, page))
    throw new InputError("Acesso restrito à administração global.");
}

export async function platformDefaults(tx: Tx) {
  return (
    (await tx.globalSettings.findUnique({
      where: { id: "global" },
      select: {
        defaultTimezone: true,
        defaultAdvanceDays: true,
        defaultCancelMinutes: true,
        defaultSimultaneousLimit: true,
      },
    })) ?? defaults
  );
}

export async function saveDefaults(tx: Tx, ctx: Context, form: FormData) {
  globalScope(ctx, "globais");
  const data = parse(globalSchema, form);
  const before = await platformDefaults(tx);
  await tx.globalSettings.upsert({
    where: { id: "global" },
    update: data,
    create: { id: "global", ...data },
  });
  await audit(tx, ctx, {
    organizationId: null,
    action: "Alteração de parâmetros globais",
    target: "GlobalSettings",
    targetId: "global",
    before,
    after: data,
  });
  return "Padrões atualizados para novas instituições.";
}

export async function getInstitution(tx: Tx, id: string) {
  return tx.organization.findUnique({ where: { id }, include });
}

export async function saveInstitution(
  tx: Tx,
  ctx: Context,
  form: FormData,
  id?: string,
) {
  globalScope(ctx);
  const { verified, autoJoin, timezone, domains, ...data } = parse(
    institutionSchema,
    form,
  );
  const before = id ? await getInstitution(tx, id) : null;
  if (id && (!before || before.updatedAt.toISOString() !== form.get("version")))
    throw new InputError(
      "Registro alterado. Recarregue a página e tente novamente.",
    );
  if (
    await tx.organization.findFirst({
      where: { cnpj: data.cnpj, ...(id ? { id: { not: id } } : {}) },
      select: { id: true },
    })
  )
    throw new InputError("Este CNPJ já está cadastrado.");
  const settings = await platformDefaults(tx);
  const create = {
    timezone,
    autoJoin,
    advanceDays: settings.defaultAdvanceDays,
    cancelMinutes: settings.defaultCancelMinutes,
    simultaneousLimit: settings.defaultSimultaneousLimit,
  };
  const createDomains = domains.map((domain) => ({ domain }));
  const org = before
    ? await tx.organization.update({
        where: { id: before.id },
        data: {
          ...data,
          organizationsettings: {
            upsert: { create, update: { timezone, autoJoin } },
          },
          domains: {
            deleteMany: { domain: { notIn: domains } },
            create: createDomains.filter(
              (d) =>
                !before.domains.some(
                  (existing) => existing.domain === d.domain,
                ),
            ),
          },
        },
        include,
      })
    : await tx.organization.create({
        data: {
          ...data,
          domains: { create: createDomains },
          organizationsettings: { create },
        },
        include,
      });

  if (!before) {
    const { adminName, adminEmail } = parse(initialAdminSchema, form);
    if (!allowedDomain(adminEmail, createDomains))
      throw new InputError(
        "O administrador precisa usar um dos domínios autorizados.",
      );
    const user = await tx.user.upsert({
      where: { email: adminEmail },
      update: {},
      create: { email: adminEmail, name: adminName },
      select: { id: true, active: true },
    });
    if (user.id === ctx.userId || !user.active)
      throw new InputError(
        "Informe outra pessoa ativa como administradora inicial.",
      );
    const member = await tx.organizationMembership.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        displayName: adminName,
        status: "ACTIVE",
        role: "ADMIN",
      },
    });
    await audit(tx, ctx, {
      organizationId: org.id,
      action: "Cadastro de administrador inicial",
      target: "OrganizationMembership",
      targetId: member.id,
      after: { status: member.status, role: member.role },
    });
  }
  await ensureAdmin(tx, org.id);
  await audit(tx, ctx, {
    organizationId: org.id,
    action: before ? "Alteração da instituição" : "Criação da instituição",
    target: "Organization",
    targetId: org.id,
    before: before ? snapshot(before) : undefined,
    after: { ...snapshot(org), domainOwnershipConfirmed: autoJoin && verified },
  });
  return before
    ? "Instituição atualizada."
    : "Instituição cadastrada com administrador ativo.";
}

export async function setInstitutionStatus(
  tx: Tx,
  ctx: Context,
  id: string,
  active: boolean,
) {
  globalScope(ctx);
  const current = await tx.organization.findUnique({
    where: { id },
    select: { active: true },
  });
  if (!current || current.active === active)
    throw new InputError("Recarregue a lista de instituições.");
  if (active) await ensureAdmin(tx, id);
  await tx.organization.update({ where: { id }, data: { active } });
  await audit(tx, ctx, {
    organizationId: id,
    action: active ? "Ativação da instituição" : "Desativação da instituição",
    target: "Organization",
    targetId: id,
    before: current,
    after: { active },
  });
  return active ? "Instituição ativada." : "Instituição desativada.";
}
