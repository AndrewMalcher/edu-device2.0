import { scoped } from "../infrastructure/scope";

import type { Context } from "@/application/access";
import {
  metrics,
  scope,
  bookingLabels,

} from "@/application/dashboard";
import { DateTime } from "luxon";
import Link from "next/link";
import { Charts, Period } from "@/components/charts";
import { Details, Read } from "@/components/details";
import { markRead } from "@/app/actions";
import {
  CalendarDays,
  CalendarClock,
  MonitorCheck,
  Wrench,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
export async function Operations({
  ctx,
  page,
  p,
  days,
  unreadCount,
}: {
  ctx: Context;
  page: string;
  p: number;
  days: number;
  unreadCount: number;
}) {
  const { org: organizationId, role, memberId: id, timezone: zone } = ctx;
  if (!id) return null;
  return scoped(ctx.org, async (db) => {
    const url = "/?org=" + encodeURIComponent(organizationId) + "&page=";
    const where = { organizationId },
      personal = { ...where, recipientId: id };
    const now = DateTime.now().setZone(zone).setLocale("pt-BR");
    const fmt = (d: Date, format = "dd/MM/yyyy HH:mm") =>
      DateTime.fromJSDate(d, { zone }).toFormat(format);
    const home = page === "inicio",
      filter = scope(organizationId, id, role);
    const stats = home ? await metrics(db, filter, now, Number(days)) : null;
    const size = home ? 5 : 20,
      paging = { take: size + 1, skip: home ? 0 : (p - 1) * size };
    let headers: string[] = [],
      rows: React.ReactNode[] = [];
    if (home || page === "reservas") {
      headers = [
        "Data e horário",
        "Professor",
        "Equipamento",
        "Sala",
        "Status",
        "",
      ];
      const bookings = await db.booking.findMany({
        where: {
          ...filter,
          ...(home
            ? {
                start: { gte: now.toJSDate() },
                status: { in: ["CONFIRMED" as const, "PENDING" as const] },
              }
            : {}),
        },
        include: {
          room: { include: { building: true } },
          teacher: { include: { user: true } },
          bookingitembooking: { include: { type: true } },
        },
        orderBy: [{ start: home ? "asc" : "desc" }, { id: "asc" }],
        ...paging,
      });
      rows = bookings.map((b) => {
        const items =
          b.bookingitembooking
            .map((i) => i.quantity + " × " + i.type.name)
            .join(", ") || "—";
        const time = fmt(b.start, "HH:mm") + " – " + fmt(b.end, "HH:mm");
        return (
          <tr key={b.id}>
            <td>
              <strong>{fmt(b.start, "dd/MM/yyyy")}</strong>
              <small>{time}</small>
            </td>
            <td>{b.teacher.user.name}</td>
            <td>{items}</td>
            <td>{b.room.name}</td>
            <td>
              <span className={"badge " + b.status}>
                {bookingLabels[b.status]}
              </span>
            </td>
            <td>
              <Details
                data={{
                  Período: fmt(b.start) + " – " + fmt(b.end),
                  Professor: b.teacher.user.name,
                  Disciplina: b.subject,
                  Local: b.room.building.name + " · " + b.room.name,
                  Equipamentos: items,
                  Status: bookingLabels[b.status],
                  Finalidade: b.purpose,
                  Observações: b.notes || "—",
                }}
              />
            </td>
          </tr>
        );
      });
    } else if (page === "avisos") {
      headers = ["Recebida em", "Mensagem", "Estado"];
      rows = (
        await db.notification.findMany({
          where: personal,
          orderBy: { createdAt: "desc" },
          ...paging,
        })
      ).map((x) => (
        <tr key={x.id}>
          <td>{fmt(x.createdAt)}</td>
          <td>{x.message}</td>
          <td>{x.readAt ? "Lida" : "Nova"}</td>
        </tr>
      ));
    }
    const change = stats?.previous
      ? Math.round((stats.total / stats.previous - 1) * 100)
      : null;
    const personalView = role === "TEACHER";
    const operator = role === "IT_OPERATOR";
    const title = home
      ? personalView
        ? "Início"
        : operator
          ? "Visão geral"
          : "Dashboard"
      : page === "reservas"
        ? personalView
          ? "Minhas reservas"
          : "Reservas"
        : page === "avisos"
          ? "Notificações"
          : "Visão geral";
    return (
      <>
        <div className="heading">
          <div>
            <h1>{title}</h1>
            <p>
              {personalView && home
                ? "Olá, " + ctx.name.split(" ")[0] + " · "
                : operator && home
                  ? "Operação diária · "
                  : ""}
              {now.toFormat("cccc, dd 'de' LLLL 'de' yyyy")}
            </p>
          </div>
          {home && <Period url={url + page} days={days} />}
          {page === "avisos" && unreadCount > 0 && (
            <Read action={markRead.bind(null, organizationId)} />
          )}
        </div>
        {home && (personalView || operator) && (
          <div className="flex gap-3 flex-wrap mb-5">
            {[
              [
                "reservas",
                personalView ? "Minhas reservas" : "Todas as reservas",
              ],
              [
                "inventario",
                personalView ? "Consultar equipamentos" : "Inventário",
              ],
              ["avisos", "Notificações"],
            ].map(([key, label]) => (
              <Link key={key} className="period" href={url + key}>
                {label}
                <ArrowRight size={15} />
              </Link>
            ))}
          </div>
        )}
        {stats && (
          <>
            <div className="stats">
              {(
                [
                  [
                    personalView ? "Minhas reservas" : "Total de reservas",
                    stats.total,
                    CalendarDays,
                    "blue",
                    change === null ? (
                      "Sem base anterior"
                    ) : (
                      <>
                        <b className={change >= 0 ? "positive" : "negative"}>
                          {change >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                          {Math.abs(change)}%
                        </b>{" "}
                        vs. período anterior
                      </>
                    ),
                  ],
                  [
                    operator ? "Operação de hoje" : "Reservas hoje",
                    stats.today,
                    CalendarClock,
                    "purple",
                    operator
                      ? stats.pendingToday + " pendentes"
                      : stats.future + " reservas futuras",
                  ],
                  [
                    "Disponíveis",
                    stats.available,
                    MonitorCheck,
                    "green",
                    operator
                      ? stats.activeDevices + " em utilização"
                      : "Estado do inventário",
                  ],
                  [
                    "Em manutenção",
                    stats.maintenance,
                    Wrench,
                    "orange",
                    "Equipamentos em reparo",
                  ],
                ] as const
              ).map(([label, value, Icon, color, caption]) => (
                <article className="card" key={label}>
                  <div className={"icon " + color}>
                    <Icon size={21} />
                  </div>
                  {label}
                  <strong>{value}</strong>
                  <small>{caption}</small>
                </article>
              ))}
            </div>
            <Charts series={stats.series} distribution={stats.distribution} />
          </>
        )}
        <section className="card table-card">
          {home && (
            <div className="table-title">
              <h2>Próximas reservas</h2>
              <Link href={url + "reservas"}>
                Ver todas <ArrowRight size={16} />
              </Link>
            </div>
          )}
          {rows.length ? (
            <div className="overflow-auto">
              <table>
                <thead>
                  <tr>
                    {headers.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>{rows.slice(0, size)}</tbody>
              </table>
            </div>
          ) : (
            <p className="p-8 text-center">
              {home ? "Nenhuma reserva futura." : "Nenhum registro encontrado."}
            </p>
          )}
          {!home && (p > 1 || rows.length > size) && (
            <div className="table-title">
              {p > 1 && (
                <Link href={url + page + "&p=" + (p - 1)}>Anterior</Link>
              )}
              Página {p}
              {rows.length > size && (
                <Link href={url + page + "&p=" + (p + 1)}>Próxima</Link>
              )}
            </div>
          )}
        </section>
      </>
    );
  });
}
