import { scoped } from "../infrastructure/scope";

import type { Context } from "@/application/access";
import Link from "next/link";
import { DateTime } from "luxon";
export async function Audit({ ctx, p }: { ctx: Context; p: number }) {
  const global = ctx.org === "global";
  const rows = await scoped(ctx.org, (db) =>
    db.auditLog.findMany({
      where: global ? {} : { organizationId: ctx.org },
      include: {
        actor: { select: { user: { select: { name: true } } } },
        actorUser: { select: { name: true } },
        organization: { select: { name: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (p - 1) * 20,
      take: 21,
    }),
  );
  const url = "/?org=" + encodeURIComponent(ctx.org) + "&page=auditoria&p=";
  return (
    <section className="card table-card">
      {rows.length ? (
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                <th>Data e hora</th>
                {global && <th>Instituição</th>}
                <th>Responsável</th>
                <th>Ação</th>
                <th>Registro</th>
                <th>Resultado</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 20).map((x) => (
                <tr key={x.id}>
                  <td>
                    {DateTime.fromJSDate(x.createdAt, {
                      zone: ctx.timezone,
                    }).toFormat("dd/MM/yyyy HH:mm:ss")}
                  </td>
                  {global && <td>{x.organization?.name ?? "Plataforma"}</td>}
                  <td>
                    {x.actor?.user.name ??
                      (global ? x.actorUser?.name : null) ??
                      (x.actorUserId
                        ? "Administração global"
                        : "Não identificado")}
                  </td>
                  <td>{x.action}</td>
                  <td>
                    <details>
                      <summary className="cursor-pointer">{x.target}</summary>
                      <small>Evento · {x.id}</small>
                      {x.targetId && <small>Registro · {x.targetId}</small>}
                      {x.before != null && (
                        <pre className="text-xs">
                          Antes {JSON.stringify(x.before, null, 2)}
                        </pre>
                      )}
                      {x.after != null && (
                        <pre className="text-xs">
                          Depois {JSON.stringify(x.after, null, 2)}
                        </pre>
                      )}
                    </details>
                  </td>
                  <td>
                    <span
                      className={
                        "badge " +
                        (x.result === "SUCCESS" ? "CONFIRMED" : "BLOCKED")
                      }
                    >
                      {x.result === "SUCCESS" ? "Sucesso" : "Recusado"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="p-8 text-center">Nenhum registro encontrado.</p>
      )}
      {(p > 1 || rows.length > 20) && (
        <div className="table-title">
          {p > 1 && <Link href={url + (p - 1)}>Anterior</Link>}Página {p}
          {rows.length > 20 && <Link href={url + (p + 1)}>Próxima</Link>}
        </div>
      )}
    </section>
  );
}
