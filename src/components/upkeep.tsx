import Link from "next/link";
import { DateTime } from "luxon";
import { ArrowLeft, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import type { Context } from "@/application/access";
import { scoped } from "@/infrastructure/scope";
import { mutate } from "@/application/secure";
import { deviceLabels } from "@/application/dashboard";
import {
  maintenanceDetail,
  maintenanceForm,
  maintenanceList,
  progressMaintenance,
  registerMaintenance,
} from "@/application/upkeep";
import {
  maintenanceKinds,
  maintenanceStatuses,
  maintenanceQuery,
  transitions,
} from "@/domain/upkeep";
import { UpkeepForm } from "./upkeep-form";
import { Button } from "./ui/button";

type Props = { ctx: Context; query: Record<string, string> };
const badges = {
  OPEN: "PENDING",
  SCHEDULED: "ACTIVE",
  IN_PROGRESS: "ACTIVE",
  WAITING_PARTS: "PENDING",
  COMPLETED: "AVAILABLE",
  CANCELLED: "BLOCKED",
};

export async function Upkeep({ ctx, query }: Props) {
  const { org, timezone } = ctx;
  const filters = maintenanceQuery.parse(query);
  const base = "/?" + new URLSearchParams({ org, page: "manutencoes" });
  const financial = ctx.permissions.includes("inventory.financial");
  const href = (extra: Record<string, string>) => {
    const params = new URLSearchParams({ org, page: "manutencoes" });
    for (const [k, v] of Object.entries({ ...filters, ...extra }))
      if (v && k !== "create") params.set(k, String(v));
    return "/?" + params;
  };
  const back = (
    <Link
      className="inline-flex items-center gap-1 mb-4"
      href={href({ maintenanceId: "" })}
    >
      <ArrowLeft size={16} />
      Voltar à lista
    </Link>
  );
  const date = (d: Date | null, format = "dd/MM/yyyy HH:mm") =>
    d ? DateTime.fromJSDate(d, { zone: timezone }).toFormat(format) : "—";
  async function create(form: FormData) {
    "use server";
    return mutate(org, "maintenance.manage", async (tx, actor) => {
      await registerMaintenance(tx, actor, Object.fromEntries(form));
      return "Manutenção registrada.";
    });
  }
  async function progress(form: FormData) {
    "use server";
    return mutate(org, "maintenance.manage", (tx, actor) =>
      progressMaintenance(tx, actor, Object.fromEntries(form)),
    );
  }
  if (filters.create) {
    const { devices, staff } = await scoped(org, (tx) =>
      maintenanceForm(tx, ctx),
    );
    return (
      <section className="card">
        {back}
        <h2>Nova manutenção</h2>
        {devices.length === 0 ? (
          <p>Nenhum equipamento elegível para manutenção.</p>
        ) : (
          <UpkeepForm
            action={create}
            base={base}
            financial={financial}
            zone={timezone}
          >
            <label>
              Equipamento
              <select
                name="deviceId"
                className="field"
                required
                defaultValue={filters.deviceId ?? ""}
              >
                <option value="">Selecione o equipamento</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tipo de manutenção
              <select
                name="kind"
                className="field"
                required
                defaultValue="CORRECTIVE"
              >
                {Object.entries(maintenanceKinds).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-full">
              Título
              <input
                name="title"
                className="field"
                required
                minLength={2}
                maxLength={120}
              />
            </label>
            <label className="col-span-full">
              Descrição do problema
              <textarea
                name="reason"
                className="field"
                required
                minLength={2}
                maxLength={3000}
              />
            </label>
            <label>
              Responsável
              <select
                name="assigneeId"
                className="field"
                required
                defaultValue={ctx.memberId ?? ""}
              >
                {staff.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.user.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Prestador de serviço (opcional)
              <input name="provider" className="field" maxLength={160} />
            </label>
            <label className="col-span-full">
              Observações (opcional)
              <textarea name="notes" className="field" maxLength={3000} />
            </label>
            <label className="col-span-full flex gap-2 items-center">
              <input type="checkbox" name="blocking" defaultChecked />
              Impedir o uso do equipamento a partir do início da manutenção
            </label>
          </UpkeepForm>
        )}
      </section>
    );
  }
  const id = filters.maintenanceId;
  if (id) {
    const detail = await scoped(org, (tx) => maintenanceDetail(tx, ctx, id));
    if (!detail) notFound();
    const { record: r, allowed, events } = detail;
    const fields = [
      ["Equipamento", r.device.code + " · " + r.device.name],
      ["Status atual do equipamento", deviceLabels[r.device.status]],
      ["Tipo", maintenanceKinds[r.kind]],
      ["Impede uso durante o serviço", r.blocking ? "Sim" : "Não"],
      ["Carrinho na abertura", r.cart?.name],
      ["Responsável", r.assignee?.user.name],
      ["Prestador de serviço", r.provider],
      ...(financial
        ? [
            [
              "Custo",
              r.cost
                ? new Intl.NumberFormat("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  }).format(Number(r.cost))
                : "—",
            ],
          ]
        : []),
      ["Abertura", date(r.createdAt)],
      ["Início previsto", date(r.plannedStartAt)],
      ["Início efetivo", date(r.startedAt)],
      ["Previsão de conclusão", date(r.dueAt)],
      ["Conclusão efetiva", date(r.finishedAt)],
      ["Identificador", r.id],
      ["Descrição do problema", r.reason],
      ["Observações", r.notes],
      [
        r.status === "CANCELLED"
          ? "Motivo do cancelamento"
          : "Solução aplicada",
        r.solution,
      ],
    ];
    return (
      <div className="grid gap-4">
        <section className="card">
          {back}
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="wrap-anywhere">{r.title}</h2>
            <span className={"badge " + badges[r.status]}>
              {maintenanceStatuses[r.status]}
            </span>
          </div>
          <dl className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {fields.map(([key, value]) => (
              <div key={key} className="wrap-anywhere">
                <dt className="text-muted text-xs">{key}</dt>
                <dd className="whitespace-pre-wrap">{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </section>
        {transitions[r.status].length > 0 && (
          <section className="card">
            <h2>Atualizar andamento</h2>
            <UpkeepForm
              key={r.updatedAt.toISOString()}
              action={progress}
              base={base}
              allowed={allowed}
              current={r.status}
              financial={financial}
              zone={timezone}
              cost={financial ? r.cost?.toString() : undefined}
              dueAt={r.dueAt ? date(r.dueAt, "yyyy-MM-dd'T'HH:mm") : undefined}
              plannedStartAt={
                r.plannedStartAt
                  ? date(r.plannedStartAt, "yyyy-MM-dd'T'HH:mm")
                  : undefined
              }
            >
              <input type="hidden" name="id" value={r.id} />
              <input
                type="hidden"
                name="version"
                value={r.updatedAt.toISOString()}
              />
            </UpkeepForm>
          </section>
        )}
        <section className="card">
          <h2>Histórico</h2>
          <ol className="mt-3 divide-y divide-line">
            {events.map((event, i) => (
              <li key={i} className="py-2">
                <strong>{event.action}</strong>
                <p>
                  {date(event.createdAt)} ·{" "}
                  {event.actor?.user.name ?? "Sistema"}
                </p>
              </li>
            ))}
          </ol>
          {!events.length && <p>Nenhuma alteração registrada.</p>}
        </section>
      </div>
    );
  }
  const { rows, total, page, pages } = await scoped(org, (tx) =>
    maintenanceList(tx, ctx, filters),
  );
  return (
    <section className="card table-card">
      <div className="table-title">
        <div>
          <h2>Ordens de manutenção</h2>
          <p>
            {total === 1 ? "1 registro" : total + " registros"}
            {filters.cartId && " · Carrinho na abertura"}
            {filters.deviceId && " · Equipamento selecionado"}
          </p>
        </div>
        <Link
          className="rounded-lg bg-blue-600 !text-white px-4 py-3 hover:bg-blue-700"
          href={
            base +
            "&create=1" +
            (filters.deviceId
              ? "&deviceId=" + encodeURIComponent(filters.deviceId)
              : "")
          }
        >
          <Plus size={17} />
          Nova manutenção
        </Link>
      </div>
      <form
        className="px-5 pb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5 items-end"
        method="get"
      >
        <input type="hidden" name="org" value={org} />
        <input type="hidden" name="page" value="manutencoes" />
        {filters.deviceId && (
          <input type="hidden" name="deviceId" value={filters.deviceId} />
        )}
        {filters.cartId && (
          <input type="hidden" name="cartId" value={filters.cartId} />
        )}
        <label>
          Pesquisar
          <input
            type="search"
            maxLength={100}
            placeholder="Título, equipamento ou responsável"
            name="q"
            className="field"
            defaultValue={filters.q}
          />
        </label>
        <label>
          Tipo
          <select
            className="field"
            name="kind"
            defaultValue={filters.kind ?? ""}
          >
            <option value="">Todos</option>
            {Object.entries(maintenanceKinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            className="field"
            name="status"
            defaultValue={filters.status ?? ""}
          >
            <option value="">Todos</option>
            {Object.entries(maintenanceStatuses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ordenar por
          <select className="field" name="sort" defaultValue={filters.sort}>
            <option value="recent">Mais recentes</option>
            <option value="old">Mais antigas</option>
            <option value="due">Prazo</option>
            <option value="title">Título</option>
          </select>
        </label>
        <div className="flex items-center gap-3">
          <Button variant="outline">Filtrar</Button>
          <Link href={base}>Limpar</Link>
        </div>
      </form>
      {rows.length ? (
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                {[
                  "Manutenção",
                  "Equipamento",
                  "Responsável",
                  "Status",
                  "Abertura",
                  "Previsão",
                  "Ação",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="max-w-64 whitespace-normal wrap-anywhere">
                    <strong>{row.title}</strong>
                    <small>{maintenanceKinds[row.kind]}</small>
                  </td>
                  <td>
                    {row.device.code}
                    <small>{row.device.name}</small>
                  </td>
                  <td>{row.assignee?.user.name ?? "—"}</td>
                  <td>
                    <span className={"badge " + badges[row.status]}>
                      {maintenanceStatuses[row.status]}
                    </span>
                  </td>
                  <td>{date(row.createdAt)}</td>
                  <td>{date(row.dueAt)}</td>
                  <td>
                    <Link href={href({ maintenanceId: row.id })}>Detalhes</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-center p-8">Nenhuma manutenção encontrada.</p>
      )}
      {pages > 1 && (
        <div className="table-title">
          {page > 1 && (
            <Link href={href({ p: String(page - 1) })}>Anterior</Link>
          )}
          Página {page} de {pages}
          {page < pages && (
            <Link href={href({ p: String(page + 1) })}>Próxima</Link>
          )}
        </div>
      )}
    </section>
  );
}
