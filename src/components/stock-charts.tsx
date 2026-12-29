"use client";
import {
  BarChart,
  Bar,
  CartesianGrid,
  LineChart,
  Line,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts";

const tooltip = {
  contentStyle: {
    background: "var(--card)",
    border: "1px solid var(--line)",
    borderRadius: 10,
  },
  itemStyle: { color: "var(--ink)" },
  cursor: { fill: "var(--soft)" },
};
const axis = {
  axisLine: false,
  tickLine: false,
  tick: { fill: "var(--muted)", fontSize: 12 },
};

type Category = { label: string; value: number };
type Month = { month: string; opened: number; completed: number };

export function Distribution({
  title,
  series,
  color,
}: {
  title: string;
  series: Category[];
  color: string;
}) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {series.length ? (
        <>
          <div className="mt-4 max-h-72 overflow-y-auto">
            <ResponsiveContainer
              width="100%"
              height={Math.max(104, series.length * 36 + 26)}
            >
              <BarChart
                layout="vertical"
                data={series}
                margin={{ left: 0, right: 8 }}
              >
                <CartesianGrid
                  horizontal={false}
                  stroke="var(--line)"
                  strokeDasharray="4 4"
                />
                <XAxis type="number" allowDecimals={false} {...axis} />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={103}
                  interval={0}
                  {...axis}
                  tickFormatter={(name: string) =>
                    name.length <= 14 ? name : name.slice(0, 13) + "…"
                  }
                />
                <Tooltip {...tooltip} />
                <Bar
                  dataKey="value"
                  name="Equipamentos"
                  fill={color}
                  maxBarSize={18}
                  radius={[0, 5, 5, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-3">
            <summary className="cursor-pointer text-muted text-xs">
              Consultar valores
            </summary>
            <dl className="mt-2 max-h-60 overflow-auto">
              {series.map(({ label, value }) => (
                <div className="flex justify-between gap-3 py-1" key={label}>
                  <dt className="wrap-anywhere">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      ) : (
        <p>Nenhum equipamento encontrado.</p>
      )}
    </section>
  );
}

export function Trends({ series }: { series: Month[] }) {
  return (
    <section className="card md:col-span-2">
      <h2>Evolução das manutenções</h2>
      <p>Aberturas e conclusões por mês, incluindo o mês atual.</p>
      {series.some(({ opened, completed }) => opened || completed) ? (
        <>
          <div className="mt-5 text-xs">
            <ResponsiveContainer width="100%" height={210}>
              <LineChart
                data={series}
                margin={{ left: -26, right: 24, top: 10 }}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--line)"
                  strokeDasharray="4 4"
                />
                <XAxis dataKey="month" minTickGap={12} {...axis} />
                <YAxis allowDecimals={false} {...axis} />
                <Tooltip {...tooltip} />
                <Legend />
                <Line
                  dataKey="opened"
                  name="Abertas"
                  stroke="#3268f6"
                  strokeWidth={3}
                  isAnimationActive={false}
                />
                <Line
                  dataKey="completed"
                  name="Concluídas"
                  stroke="#0d9488"
                  strokeWidth={3}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-3 overflow-auto">
            <summary className="cursor-pointer text-muted text-xs">
              Consultar valores
            </summary>
            <table>
              <thead>
                <tr>
                  <th>Mês</th>
                  <th>Abertas</th>
                  <th>Concluídas</th>
                </tr>
              </thead>
              <tbody>
                {series.map(({ month, opened, completed }) => (
                  <tr key={month}>
                    <td>{month}</td>
                    <td>{opened}</td>
                    <td>{completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : (
        <p>Nenhum registro nos últimos seis meses.</p>
      )}
    </section>
  );
}
