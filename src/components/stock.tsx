import Link from "next/link";
import {
  CalendarClock,
  MonitorCheck,
  MonitorSmartphone,
  ShoppingCart,
} from "lucide-react";
import type { Context } from "@/application/access";
import { scoped } from "@/infrastructure/scope";
import {
  stockFilters,
  stockReport,
  reservableTypes,
} from "@/application/stock";
import { deviceLabels } from "@/application/dashboard";
import { Distribution, Trends } from "./stock-charts";
import { Button } from "./ui/button";

const percent = (amount: number, total: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(total ? amount / total : 0);
const modes = {
  SPACE: "Espaço físico",
  GROUPED: "Agrupado",
  INDIVIDUAL: "Individual",
};

function Filter({
  label,
  choices,
  name,
  value,
}: {
  label: string;
  choices: { id: string; name: string }[];
  name: string;
  value: string;
}) {
  return (
    <label>
      {label}
      <select className="field" name={name} defaultValue={value}>
        <option value="">Todos</option>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export async function Stock({
  ctx,
  query,
}: {
  ctx: Context;
  query: Record<string, string>;
}) {
  const org = ctx.org;
  if (ctx.role === "TEACHER") {
    const resources = await scoped(org, (tx) => reservableTypes(tx, ctx));
    return (
      <section className="card table-card">
        <div className="table-title">
          <div>
            <h2>Recursos reserváveis</h2>
            <p>
              Capacidade atual da instituição. Os valores não indicam
              disponibilidade em datas futuras.
            </p>
          </div>
        </div>
        {resources.length ? (
          <div className="overflow-auto">
            <table>
              <thead>
                <tr>
                  <th>Tipo de recurso</th>
                  <th>Controle</th>
                  <th>Operacionais</th>
                  <th>Disponíveis agora</th>
                </tr>
              </thead>
              <tbody>
                {resources.map((r) => (
                  <tr key={r.name}>
                    <td>{r.name}</td>
                    <td>{modes[r.mode]}</td>
                    <td>{r.operational}</td>
                    <td>{r.available}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-6 text-center">Nenhum tipo reservável cadastrado.</p>
        )}
      </section>
    );
  }
  const f = stockFilters.parse(query);
  const data = await scoped(org, (tx) => stockReport(tx, ctx, f));
  const { totals: t, carts, options } = data;
  const base = "/?" + new URLSearchParams({ org, page: "inventario" });
  const stats = [
    {
      name: "Equipamentos",
      value: t.total,
      information: t.active + " ativos · " + t.retired + " desativados",
      Icon: MonitorSmartphone,
      color: "blue",
    },
    {
      name: "Operacionais",
      value: t.operational,
      information: percent(t.operational, t.total) + " do total",
      Icon: MonitorCheck,
      color: "green",
    },
    {
      name: "Carrinhos",
      value: carts.count,
      information:
        percent(carts.occupied, carts.capacity) +
        " de ocupação · " +
        carts.occupied +
        "/" +
        carts.capacity,
      Icon: ShoppingCart,
      color: "purple",
    },
    {
      name: "Manutenções abertas",
      value: data.open,
      information:
        data.due + " com prazo em até 7 dias · " + data.overdue + " em atraso",
      Icon: CalendarClock,
      color: "orange",
    },
  ];
  return (
    <>
      <form
        method="get"
        className="card grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 mb-5 items-end"
        key={JSON.stringify(f)}
      >
        <input type="hidden" name="org" value={org} />
        <input type="hidden" name="page" value="inventario" />
        <Filter
          label="Tipo de recurso"
          choices={options.types}
          value={f.typeId}
          name="typeId"
        />
        <Filter
          label="Carrinho"
          choices={[...options.carts, { id: "none", name: "Sem carrinho" }]}
          value={f.cartId}
          name="cartId"
        />
        <Filter
          label="Bloco"
          choices={options.buildings}
          value={f.buildingId}
          name="buildingId"
        />
        <Filter
          label="Sala"
          choices={options.rooms}
          value={f.roomId}
          name="roomId"
        />
        <Filter
          label="Status"
          choices={Object.entries(deviceLabels).map(([id, name]) => ({
            id,
            name,
          }))}
          value={f.status}
          name="status"
        />
        <div className="flex items-center gap-3">
          <Button className="py-2.5">Filtrar</Button>
          <Link href={base}>Limpar</Link>
        </div>
      </form>
      <div className="stats">
        {stats.map(({ name, value, information, Icon, color }) => (
          <article className="card" key={name}>
            <div className={"icon " + color}>
              <Icon size={21} />
            </div>
            {name}
            <strong>{value}</strong>
            <small>{information}</small>
          </article>
        ))}
      </div>
      <section className="card mb-5">
        <h2>Capacidade atual</h2>
        <p>
          Considera o status dos equipamentos, dos carrinhos e dos tipos de
          recurso.
        </p>
        <dl className="grid gap-4 grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 mt-4">
          {(
            [
              ["Disponíveis", t.available],
              ["Em utilização", t.inUse],
              ["Em manutenção", t.maintenance],
              ["Indisponíveis", t.blocked],
              ["Extraviados", t.lost],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted text-sm">{label}</dt>
              <dd className="font-semibold text-2xl">{value}</dd>
            </div>
          ))}
        </dl>
        {f.status && (
          <small className="mt-4">
            O filtro considera o status individual. A ocupação usa todos os
            equipamentos nos carrinhos selecionados.
          </small>
        )}
      </section>
      <div className="grid gap-5 md:grid-cols-2">
        <Distribution
          title="Por tipo de recurso"
          series={data.types}
          color="#3268f6"
        />
        <Distribution
          title="Por status individual"
          series={data.status}
          color="#7c5bd7"
        />
        <Distribution
          title="Por estado de conservação"
          series={data.conditions}
          color="#0d9488"
        />
        <Distribution
          title="Por localização"
          series={data.locations}
          color="#4476ba"
        />
        <Trends series={data.trend} />
      </div>
    </>
  );
}
