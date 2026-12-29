import type { DeviceStatus, Prisma } from "@prisma/client";
import type { Context } from "./access";
import { audit, InputError, type Tx } from "./secure";
import { changeStatus } from "./devices";
import {
  registration,
  update,
  transitions,
  closingOptions,
  inProgress,
  schedule,
  maintenanceStatuses,
  type MaintenanceQuery,
} from "../domain/upkeep";

function requireStaff(ctx: Context) {
  if (!ctx.memberId || !ctx.permissions.includes("maintenance.manage"))
    throw new InputError("Acesso restrito à equipe de manutenção.");
}
const canSeeCost = (ctx: Context) =>
  ctx.permissions.includes("inventory.financial");
const staffWhere = (
  organizationId: string,
): Prisma.OrganizationMembershipWhereInput => ({
  organizationId,
  status: "ACTIVE",
  user: { active: true },
  definition: { grants: { some: { permission: "maintenance.manage" } } },
});
const equipment = {
  id: true,
  code: true,
  name: true,
  status: true,
  condition: true,
  cartId: true,
  type: { select: { active: true } },
  cart: { select: { status: true } },
} as const;
type Equipment = Prisma.DeviceGetPayload<{ select: typeof equipment }>;

async function lockDevice(tx: Tx, organizationId: string, id: string) {
  await tx.$queryRaw`SELECT id FROM "Device" WHERE "organizationId"=${organizationId} AND id=${id} FOR UPDATE`;
  const device = await tx.device.findFirst({
    where: { organizationId, id },
    select: equipment,
  });
  if (!device) throw new InputError("Equipamento não encontrado.");
  return device;
}

function checkStart(device: Equipment) {
  if (
    device.status === "ACTIVE" ||
    device.status === "RETIRED" ||
    device.status === "LOST"
  )
    throw new InputError(
      "Não é possível iniciar manutenção em um equipamento em utilização, desativado ou extraviado.",
    );
}

function dates(input: Parameters<typeof schedule>[0], ctx: Context) {
  try {
    return schedule(input, ctx.timezone, new Date());
  } catch (error) {
    if (error instanceof RangeError) throw new InputError(error.message);
    throw error;
  }
}

function snapshot(record: {
  status: string;
  deviceId: string;
  kind: string;
  blocking: boolean;
  plannedStartAt: Date | null;
  dueAt: Date | null;
  assigneeId: string | null;
}) {
  return {
    status: record.status,
    deviceId: record.deviceId,
    kind: record.kind,
    blocking: record.blocking,
    plannedStartAt: record.plannedStartAt?.toISOString() ?? null,
    dueAt: record.dueAt?.toISOString() ?? null,
    assigneeId: record.assigneeId,
  };
}

export async function registerMaintenance(tx: Tx, ctx: Context, raw: unknown) {
  requireStaff(ctx);
  const input = registration.safeParse(raw);
  if (!input.success)
    throw new InputError(
      "Confira o equipamento, o responsável e os campos da manutenção.",
    );
  const data = input.data;
  if (data.cost !== undefined && !canSeeCost(ctx))
    throw new InputError("Custo restrito à administração.");
  const organizationId = ctx.org;
  const device = await lockDevice(tx, organizationId, data.deviceId);
  if (device.status === "RETIRED" || device.status === "LOST")
    throw new InputError("Equipamento desativado ou extraviado.");
  const assignee = await tx.organizationMembership.findFirst({
    where: { ...staffWhere(organizationId), id: data.assigneeId },
    select: { id: true },
  });
  if (!assignee)
    throw new InputError(
      "Escolha um responsável ativo da equipe de manutenção.",
    );
  const startedAt = data.status === "IN_PROGRESS" ? new Date() : null;
  if (startedAt) checkStart(device);
  const record = await tx.maintenance.create({
    data: {
      ...data,
      ...dates(data, ctx),
      organizationId,
      startedAt,
      cartId: device.cartId,
    },
  });
  if (startedAt && record.blocking && device.status !== "MAINTENANCE")
    await changeStatus(
      tx,
      ctx,
      device.id,
      "MAINTENANCE",
      "Início da manutenção " + record.id,
      true,
    );
  await audit(tx, ctx, {
    organizationId,
    target: "Manutenção",
    targetId: record.id,
    action: "Abertura de manutenção",
    after: snapshot(record),
  });
  return record.id;
}

type Current = {
  id: string;
  blocking: boolean;
  status: keyof typeof maintenanceStatuses;
  device: Equipment;
};
async function choices(tx: Tx, ctx: Context, row: Current) {
  const other = await tx.maintenance.count({
    where: {
      organizationId: ctx.org,
      deviceId: row.device.id,
      id: { not: row.id },
      blocking: true,
      status: { in: inProgress },
    },
  });
  const d = row.device;
  const ready =
    d.condition !== "DAMAGED" &&
    d.type.active &&
    (!d.cart || d.cart.status === "AVAILABLE");
  return closingOptions(
    d.status,
    row.blocking && inProgress.includes(row.status),
    other > 0,
    ready,
  );
}

export async function progressMaintenance(tx: Tx, ctx: Context, raw: unknown) {
  requireStaff(ctx);
  const parsed = update.safeParse(raw);
  if (!parsed.success) throw new InputError("Confira os dados da atualização.");
  const data = parsed.data,
    organizationId = ctx.org;
  if (data.cost !== undefined && !canSeeCost(ctx))
    throw new InputError("Custo restrito à administração.");
  const current = await tx.maintenance.findFirst({
    where: { organizationId, id: data.id },
  });
  if (!current) throw new InputError("Manutenção não encontrada.");
  if (current.updatedAt.toISOString() !== data.version)
    throw new InputError("O registro foi alterado. Atualize a página.");
  if (!transitions[current.status].includes(data.status))
    throw new InputError("Mudança de status não permitida.");
  const device = await lockDevice(tx, organizationId, current.deviceId);
  const closing = data.status === "COMPLETED" || data.status === "CANCELLED";
  let next: DeviceStatus | undefined;
  if (closing) {
    if (!data.solution || data.solution.length < 2)
      throw new InputError(
        "Informe a solução aplicada ou o motivo do cancelamento.",
      );
    const allowed = await choices(tx, ctx, { ...current, device });
    next = allowed.find((status) => status === data.finalStatus);
    if (!next)
      throw new InputError(
        "Confirme um status compatível com o equipamento e as demais manutenções. Atualize a página para verificar.",
      );
  } else if (data.status === "IN_PROGRESS") {
    checkStart(device);
    if (current.blocking) next = "MAINTENANCE";
  }
  const updated = await tx.maintenance.update({
    where: { organizationId_id: { organizationId, id: data.id } },
    data: {
      status: data.status,
      ...(data.status === "SCHEDULED" ? dates(data, ctx) : {}),
      startedAt:
        data.status === "IN_PROGRESS" && !current.startedAt
          ? new Date()
          : undefined,
      finishedAt: data.status === "COMPLETED" ? new Date() : undefined,
      solution: closing ? data.solution : undefined,
      cost: closing ? data.cost : undefined,
    },
  });
  if (next && next !== device.status)
    await changeStatus(
      tx,
      ctx,
      device.id,
      next,
      "Manutenção " + data.id + " · " + maintenanceStatuses[data.status],
      true,
    );
  await audit(tx, ctx, {
    organizationId,
    target: "Manutenção",
    targetId: current.id,
    action: "Manutenção · " + maintenanceStatuses[updated.status],
    before: snapshot(current),
    after: snapshot(updated),
  });
  return "Manutenção atualizada.";
}

export async function maintenanceForm(tx: Tx, ctx: Context) {
  requireStaff(ctx);
  const devices = await tx.device.findMany({
    where: { organizationId: ctx.org, status: { notIn: ["RETIRED", "LOST"] } },
    select: { id: true, name: true, code: true },
    orderBy: { code: "asc" },
  });
  const staff = await tx.organizationMembership.findMany({
    where: staffWhere(ctx.org),
    select: { id: true, user: { select: { name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return { devices, staff };
}

export async function maintenanceDetail(tx: Tx, ctx: Context, id: string) {
  requireStaff(ctx);
  const organizationId = ctx.org;
  const record = await tx.maintenance.findFirst({
    where: { id, organizationId },
    select: {
      id: true,
      device: { select: equipment },
      cart: { select: { name: true } },
      assignee: { select: { user: { select: { name: true } } } },
      cost: canSeeCost(ctx),
      kind: true,
      status: true,
      blocking: true,
      title: true,
      reason: true,
      createdAt: true,
      updatedAt: true,
      plannedStartAt: true,
      dueAt: true,
      startedAt: true,
      finishedAt: true,
      provider: true,
      solution: true,
      notes: true,
    },
  });
  if (!record) return null;
  const events = await tx.auditLog.findMany({
    where: { organizationId, target: "Manutenção", targetId: id },
    select: {
      action: true,
      createdAt: true,
      actor: { select: { user: { select: { name: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });
  return { record, events, allowed: await choices(tx, ctx, record) };
}

export async function maintenanceList(
  tx: Tx,
  ctx: Context,
  f: MaintenanceQuery,
) {
  requireStaff(ctx);
  const search = { contains: f.q, mode: "insensitive" as const };
  const where: Prisma.MaintenanceWhereInput = {
    organizationId: ctx.org,
    status: f.status,
    kind: f.kind,
    cartId: f.cartId,
    deviceId: f.deviceId,
    ...(f.q
      ? {
          OR: [
            { title: search },
            { device: { is: { code: search } } },
            { device: { is: { name: search } } },
            { assignee: { is: { user: { name: search } } } },
          ],
        }
      : {}),
  };
  const sorts: Record<
    MaintenanceQuery["sort"],
    Prisma.MaintenanceOrderByWithRelationInput
  > = {
    recent: { createdAt: "desc" },
    old: { createdAt: "asc" },
    title: { title: "asc" },
    due: { dueAt: { sort: "asc", nulls: "last" } },
  };
  const total = await tx.maintenance.count({ where });
  const size = 12,
    pages = Math.max(1, Math.ceil(total / size)),
    page = Math.min(f.p, pages);
  const rows = await tx.maintenance.findMany({
    where,
    select: {
      id: true,
      title: true,
      status: true,
      device: { select: { code: true, name: true } },
      kind: true,
      createdAt: true,
      dueAt: true,
      assignee: { select: { user: { select: { name: true } } } },
    },
    orderBy: [sorts[f.sort], { id: "asc" }],
    skip: (page - 1) * size,
    take: size,
  });
  return { rows, total, pages, page };
}
