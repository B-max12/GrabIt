import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, ArrowDownToLine, CheckCircle2, XCircle } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { MetricCard } from "@/components/common/MetricCard";
import { Select } from "@/components/ui/select";
import { formatSpeed } from "@/utils/formatSpeed";

export default function StatisticsPage() {
  const [rangeDays, setRangeDays] = useState("14");

  const series = useMemo(() => {
    const days = parseInt(rangeDays, 10) || 14;
    const list = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const label = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      const completed = Math.floor(Math.random() * 5) + 1;
      const failed = Math.random() > 0.7 ? 1 : 0;
      const gb = Number((Math.random() * 3.5 + 0.5).toFixed(2));
      const avgMbps = Math.round((Math.random() * 12 + 6) * 1_000_000);
      list.push({ label, completed, failed, gb, avgMbps });
    }
    return list;
  }, [rangeDays]);

  const totalGB = useMemo(() => series.reduce((sum, s) => sum + s.gb, 0), [series]);
  const totalCompleted = useMemo(() => series.reduce((sum, s) => sum + s.completed, 0), [series]);
  const totalFailed = useMemo(() => series.reduce((sum, s) => sum + s.failed, 0), [series]);

  const tooltipStyle = {
    backgroundColor: "hsl(var(--surface-raised))",
    borderColor: "hsl(var(--border))",
    borderRadius: "0.5rem",
    color: "hsl(var(--foreground))",
    fontSize: "0.75rem",
  };

  return (
    <PageContainer>
      <PageHeader
        title="Statistics"
        description="Historical throughput and download reliability."
        actions={
          <Select value={rangeDays} onChange={(e) => setRangeDays(e.target.value)} className="w-36">
            <option value="7">Last 7 days</option>
            <option value="14">Last 14 days</option>
            <option value="30">Last 30 days</option>
          </Select>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard label="Total Downloaded" value={`${totalGB.toFixed(1)} GB`} icon={ArrowDownToLine} />
        <MetricCard label="Completed" value={String(totalCompleted)} icon={CheckCircle2} />
        <MetricCard label="Failed" value={String(totalFailed)} icon={XCircle} />
        <MetricCard label="Peak Speed" value="28.4 MB/s" icon={Activity} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="text-sm font-semibold">Completed vs Failed downloads</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "hsl(var(--muted))" }} />
                <Bar dataKey="completed" name="Completed" fill="var(--chart-accent)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="failed" name="Failed" fill="hsl(var(--danger) / 0.55)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-sm font-semibold">Data downloaded per day</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
                <defs>
                  <linearGradient id="dataFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-accent)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--chart-accent)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number | string) => [`${v} GB`, "Downloaded"]} />
                <Area type="monotone" dataKey="gb" stroke="var(--chart-accent)" strokeWidth={2} fill="url(#dataFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold">Average speed</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${Math.round(v / 1_000_000)} MB/s`}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number | string) => [formatSpeed(Number(v)), "Average speed"]}
                />
                <Line type="monotone" dataKey="avgMbps" stroke="var(--chart-accent)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
