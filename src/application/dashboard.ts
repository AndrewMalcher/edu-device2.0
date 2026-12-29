import type { Prisma } from "@prisma/client";
import { DateTime } from "luxon";
import type { Role } from "@prisma/client";
export const bookingLabels = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmada",
  COMPLETED: "Concluída",
  ACTIVE: "Em utilização",
  ABSENT: "Não comparecimento",
  CANCELLED: "Cancelada",
};
export const deviceLabels = {
  AVAILABLE: "Disponível",
  MAINTENANCE: "Em manutenção",
  ACTIVE: "Em utilização",
  BLOCKED: "Indisponível",
  RETIRED: "Desativado", LOST:"Extraviado",
};
export function scope(organizationId: string, id: string, role: Role) {
  return { organizationId, ...(role === "TEACHER" ? { teacherId: id } : {}) };
}
export async function metrics(
  db: Prisma.TransactionClient,
  where: ReturnType<typeof scope>,
  now: DateTime,
  days: number,
) {
  const today = now.startOf("day"),
    first = today.minus({ days: days - 1 }),
    until = today.plus({ days: 1 }).toJSDate();
  const [rows, previous, future, devices] = await Promise.all([
    db.booking.findMany({
      where: { ...where, start: { gte: first.toJSDate(), lt: until } },
      select: { start: true, status: true },
    }),
    db.booking.count({
      where: {
        ...where,
        start: { gte: first.minus({ days }).toJSDate(), lt: first.toJSDate() },
      },
    }),
    db.booking.count({
      where: {
        ...where,
        status: { in: ["CONFIRMED", "PENDING"] },
        start: { gt: now.toJSDate() },
      },
    }),
    db.device.groupBy({
      by: ["status"],
      where: { organizationId: where.organizationId },
      _count: true,
    }),
  ]);
  const series = Array.from({ length: days }, (_, i) => ({
    date: first.plus({ days: i }).toFormat("dd/MM"),
    total: 0,
  }));
  for (const row of rows) {
    const index = Math.floor(
      DateTime.fromJSDate(row.start, { zone: now.zone })
        .startOf("day")
        .diff(first, "days").days,
    );
    if (series[index]) series[index].total++;
  }
  const distribution = Object.entries(deviceLabels).map(([status, name]) => ({
    name,
    value: devices.find((d) => d.status === status)?._count ?? 0,
  }));
  return {
    series,
    distribution,
    total: rows.length,
    previous,
    pendingToday: rows.filter(
      (r) => r.start >= today.toJSDate() && r.status === "PENDING",
    ).length,
    activeDevices: distribution[2].value,
    future,
    today: series[days - 1].total,
    available: distribution[0].value,
    maintenance: distribution[1].value,
  };
}

