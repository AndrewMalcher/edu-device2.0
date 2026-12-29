import { DateTime } from "luxon";
import { z } from "zod";
import { capacity, capacities } from "../domain/capacity";
import { deviceWhere, conditions, statusSchema } from "../domain/devices";
import { unresolved } from "../domain/upkeep";
import { deviceLabels } from "./dashboard";
import { InputError, type Tx } from "./secure";
import type { Context } from "./access";

const idFilter = z.string().max(120).catch("");
export const stockFilters = z.object({
  typeId: idFilter,
  cartId: idFilter,
  buildingId: idFilter,
  roomId: idFilter,
  status: statusSchema.or(z.literal("")).catch(""),
});
type Filters = z.infer<typeof stockFilters>;

// The teacher projection is independent from the administrative report.
// It never selects identifiers for individual assets beyond the deduplication key.
export async function reservableTypes(tx: Tx, ctx: Context) {
  if (!ctx.memberId || !ctx.permissions.includes("availability.read"))
    throw new InputError("Acesso restrito.");
  const where = { organizationId: ctx.org };
  const types = await tx.resourceType.findMany({
    where: { ...where, active: true, reservable: true },
    select: { id: true, name: true, mode: true },
    orderBy: { name: "asc" },
  });
  const devices = await tx.device.findMany({
    where: {
      ...where,
      type: { active: true, reservable: true, mode: { not: "SPACE" } },
    },
    select: {
      id: true,
      status: true,
      typeId: true,
      cart: { select: { status: true } },
    },
  });
  const spaces = await tx.reservableSpace.groupBy({
    by: ["typeId"],
    where: {
      ...where,
      active: true,
      type: { active: true, reservable: true, mode: "SPACE" },
      room: { active: true, building: { active: true } },
    },
    _count: true,
  });
  const units = new Map(capacities(devices).byType.map((g) => [g.id, g]));
  const rooms = new Map(spaces.map((s) => [s.typeId, s._count]));
  return types.map((t) => {
    const space = t.mode === "SPACE" ? (rooms.get(t.id) ?? 0) : null;
    return {
      name: t.name,
      mode: t.mode,
      operational: space ?? units.get(t.id)?.operational ?? 0,
      available: space ?? units.get(t.id)?.available ?? 0,
    };
  });
}

function distribution(items: string[]) {
  const groups = new Map<string, number>();
  for (const item of items) groups.set(item, (groups.get(item) ?? 0) + 1);
  return Array.from(groups, ([label, value]) => ({ label, value })).sort(
    (a, b) => b.value - a.value || a.label.localeCompare(b.label, "pt-BR"),
  );
}

export async function stockReport(tx: Tx, ctx: Context, filters: Filters) {
  if (
    ctx.org === "global" ||
    ctx.role === "TEACHER" ||
    !ctx.permissions.includes("inventory.read")
  )
    throw new InputError("Acesso restrito.");
  const where = { organizationId: ctx.org };
  const selection = deviceWhere(ctx.org, filters);
  const roomSelect = { name: true, building: { select: { name: true } } };
  const items = await tx.device.findMany({
    where: selection,
    select: {
      id: true,
      cartId: true,
      status: true,
      condition: true,
      location: true,
      room: { select: roomSelect },
      type: { select: { name: true, active: true } },
      cart: { select: { status: true } },
    },
  });
  const carts = await tx.deviceCart.findMany({
    where,
    select: {
      id: true,
      name: true,
      capacity: true,
      roomId: true,
      typeId: true,
      room: { select: { buildingId: true } },
      _count: { select: { devicecart: true } },
    },
    orderBy: { name: "asc" },
  });
  const matching = new Set(items.map((x) => x.cartId));
  const filteredCarts = carts.filter(
    (c) =>
      (!filters.cartId || filters.cartId === c.id) &&
      (!filters.typeId || filters.typeId === c.typeId) &&
      (!filters.roomId || filters.roomId === c.roomId) &&
      (!filters.buildingId || filters.buildingId === c.room?.buildingId) &&
      (!filters.status || matching.has(c.id)),
  );
  const cartTotals = filteredCarts.reduce(
    (result, c) => ({
      occupied: result.occupied + c._count.devicecart,
      capacity: result.capacity + c.capacity,
    }),
    { occupied: 0, capacity: 0 },
  );
  const now = DateTime.now().setZone(ctx.timezone);
  const start = now.startOf("month").minus({ months: 5 });
  const until = now.plus({ days: 7 }).toJSDate();
  const current = now.toJSDate();
  const openWhere = { ...where, device: selection, status: { in: unresolved } };
  const open = await tx.maintenance.count({ where: openWhere });
  const due = await tx.maintenance.count({
    where: { ...openWhere, dueAt: { gte: current, lte: until } },
  });
  const overdue = await tx.maintenance.count({
    where: { ...openWhere, dueAt: { lt: current } },
  });
  const since = { gte: start.toJSDate(), lte: current };
  const records = await tx.maintenance.findMany({
    where: {
      ...where,
      device: selection,
      OR: [{ createdAt: since }, { finishedAt: since, status: "COMPLETED" }],
    },
    select: { createdAt: true, finishedAt: true, status: true },
  });
  const trend = Array.from({ length: 6 }, (_, i) => ({
    month: start.plus({ months: i }).toFormat("MM/yy"),
    opened: 0,
    completed: 0,
  }));
  function track(instant: Date, metric: "opened" | "completed") {
    if (instant > current || instant < since.gte) return;
    const month = DateTime.fromJSDate(instant, { zone: ctx.timezone }).toFormat(
      "MM/yy",
    );
    const slot = trend.find((row) => row.month === month);
    if (slot) slot[metric]++;
  }
  for (const r of records) {
    track(r.createdAt, "opened");
    if (r.status === "COMPLETED" && r.finishedAt)
      track(r.finishedAt, "completed");
  }
  const names = { id: true, name: true };
  const types = await tx.resourceType.findMany({
    where: { ...where, mode: { not: "SPACE" } },
    select: names,
    orderBy: { name: "asc" },
  });
  const buildings = await tx.building.findMany({
    where,
    select: names,
    orderBy: { name: "asc" },
  });
  const rooms = await tx.room.findMany({
    where,
    select: { ...roomSelect, id: true },
    orderBy: [{ building: { name: "asc" } }, { name: "asc" }],
  });
  const roomName = (r: { name: string; building: { name: string } }) =>
    r.building.name + " · " + r.name;
  return {
    totals: capacity(items),
    carts: { count: filteredCarts.length, ...cartTotals },
    open,
    due,
    overdue,
    trend,
    options: {
      types,
      buildings,
      carts: carts.map(({ id, name }) => ({ id, name })),
      rooms: rooms.map((r) => ({ id: r.id, name: roomName(r) })),
    },
    types: distribution(items.map((d) => d.type.name)),
    conditions: distribution(
      items.map((d) =>
        d.condition ? conditions[d.condition] : "Sem avaliação",
      ),
    ),
    status: distribution(items.map((d) => deviceLabels[d.status])),
    locations: distribution(
      items.map(
        (d) =>
          [d.room && roomName(d.room), d.location]
            .filter(Boolean)
            .join(" · ") || "Sem localização",
      ),
    ),
  };
}
