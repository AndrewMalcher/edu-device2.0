"use client";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
const colors = ["#3268f6", "#ffb649", "#15bd9c", "#f16c79", "#94a3b8", "#ad5bd9"];
const tip = {
  background: "var(--card)",
  border: "1px solid var(--line)",
  borderRadius: 10,
  color: "var(--ink)",
};
export function Period({ days, url }: { days: number; url: string }) {
  const router = useRouter();
  return (
    <label className="period">
      <CalendarDays size={17} />
      Últimos {days} dias
      <ChevronDown size={15} />
      <select
        value={days}
        aria-label="Período"
        onChange={(e) => router.push(url + "&days=" + e.target.value)}
      >
        {[7, 14, 30].map((n) => (
          <option value={n} key={n}>
            Últimos {n} dias
          </option>
        ))}
      </select>
    </label>
  );
}
export function Charts({
  series,
  distribution,
}: {
  series: { date: string; total: number }[];
  distribution: { name: string; value: number }[];
}) {
  const total = distribution.reduce((a, b) => a + b.value, 0);
  return (
    <div className="charts">
      <section className="card">
        <h2>Reservas por dia</h2>
        <p>Últimos {series.length} dias</p>
        <div className="plot">
          {series.some((s) => s.total) ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={series}
                margin={{ top: 12, right: 20, left: -22, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#3875ff" stopOpacity={0.25} />
                    <stop
                      offset="100%"
                      stopColor="#3875ff"
                      stopOpacity={0.01}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--line)"
                  strokeDasharray="4 4"
                />
                <XAxis
                  tickMargin={10}
                  dataKey="date"
                  axisLine={false}
                  tickLine={false}
                  minTickGap={15}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <Tooltip contentStyle={tip} />
                <Area
                  name="Reservas"
                  dataKey="total"
                  type="monotone"
                  stroke="#3268f6"
                  strokeWidth={3}
                  fill="url(#fill)"
                  dot={
                    series.length <= 14
                      ? { r: 4, strokeWidth: 2, fill: "var(--card)" }
                      : false
                  }
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <p>Sem reservas no período.</p>
          )}
        </div>
      </section>
      <section className="card">
        <h2>Status dos equipamentos</h2>
        <p>Inventário atual</p>
        <div className="donut">
          <PieChart width={166} height={166}>
            <Pie
              data={distribution}
              dataKey="value"
              innerRadius={59}
              outerRadius={77}
              stroke="var(--card)"
              strokeWidth={3}
              startAngle={90}
              endAngle={-270}
            >
              {distribution.map((d, i) => (
                <Cell key={d.name} fill={colors[i]} />
              ))}
            </Pie>
            <Tooltip contentStyle={tip} itemStyle={{ color: "var(--ink)" }} />
          </PieChart>
          <div>
            <strong>{total}</strong>Total
          </div>
        </div>
        {distribution.map(
          (d, i) =>
            (i < 3 || d.value > 0) && (
              <div key={d.name} className="legend">
                <span style={{ background: colors[i] }} />
                {d.name}
                <strong>{d.value}</strong>
              </div>
            ),
        )}
      </section>
    </div>
  );
}

