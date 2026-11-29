import { useEffect, useMemo, useState } from "react";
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
import { ArrowDownToLine, CheckCircle2, Gauge, TrendingUp, XCircle } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { MetricCard } from "@/components/common/MetricCard";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingState } from "@/components/common/LoadingState";
import { Select } from "@/components/ui/select";
import { isTauri } from "@/services/tauri";
import { fillDays, getStatistics, type StatisticsData } from "@/services/statisticsService";
import { formatBytes } from "@/utils/formatBytes";
import { formatSpeed } from "@/utils/formatSpeed";

const RANGES = [
  { days: 7, label: "7 Days" },
  { days: 14, label: "14 Days" },
  { days: 30, label: "30 Days" },
  { days: 90, label: "3 Months" },
  { days: 365, label: "1 Year" },
];

const tooltipStyle = {
  backgroundColor: "hsl(var(--surface-raised))",
  borderColor: "hsl(var(--border))",
  borderRadius: "0.5rem",
  color: "hsl(var(--foreground))",
  fontSize: "0.75rem",
};

export default function StatisticsPage() {
  const [rangeDays, setRangeDays] = useState(14);
  const [data, setData] = useState<StatisticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauri()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getStatistics(rangeDays)
      .then((res) => {
        setData(res);
      })
      .catch(() => {
        setData(null);
      })
      .finally(() => setLoading(false));
  }, [rangeDays]);

  const filledDays = useMemo(() => {
    if (!data) return [];
    return fillDays(data.days, rangeDays);
  }, [data, rangeDays]);

  const chartSeries = useMemo(() => {
    return filledDays.map((d) => {
      const parts = d.date.split("-");
      const label = parts.length === 3 ? `${parts[1]}/${parts[2]}` : d.date;
      return {
        label,
        downloadedBytes: d.downloadedBytes,
        mb: Number((d.downloadedBytes / (1024 * 1024)).toFixed(1)),
        completed: d.completed,
        failed: d.failed,
        averageSpeed: d.averageSpeed,
        peakSpeed: d.peakSpeed,
      };
    });
  }, [filledDays]);

  return (
    <PageContainer>
      <PageHeader
        title="Statistics"
        description="Historical throughput and download reliability recorded locally."
        actions={
          <Select
            value={String(rangeDays)}
            onChange={(e) => setRangeDays(Number(e.target.value))}
            className="w-36"
            aria-label="Select statistics range"
          >
            {RANGES.map((r) => (
              <option key={r.days} value={r.days}>
                {r.label}
              </option>
            ))}
          </Select>
        }
      />

      {loading ? (
        <LoadingState label="Loading statistics…" />
      ) : !data || data.totalBytes === 0 && data.completed === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No download statistics yet"
          description="Complete some downloads to see bandwidth throughput, completion rates, and speed peaks."
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <MetricCard
              label="Total Downloaded"
              value={formatBytes(data.totalBytes)}
              icon={ArrowDownToLine}
            />
            <MetricCard
              label="Completed"
              value={String(data.completed)}
              icon={CheckCircle2}
            />
            <MetricCard
              label="Failed"
              value={String(data.failed)}
              icon={XCircle}
            />
            <MetricCard
              label="Average Speed"
              value={formatSpeed(data.averageSpeed)}
              icon={Gauge}
            />
            <MetricCard
              label="Peak Speed"
              value={formatSpeed(data.peakSpeed)}
              icon={TrendingUp}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="card p-4">
              <h2 className="mb-4 text-sm font-semibold">Downloaded Data (MB)</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartSeries}>
                    <defs>
                      <linearGradient id="bytesGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} unit=" MB" />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area
                      type="monotone"
                      dataKey="mb"
                      stroke="hsl(var(--primary))"
                      fillOpacity={1}
                      fill="url(#bytesGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card p-4">
              <h2 className="mb-4 text-sm font-semibold">Completed vs Failed</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartSeries}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="completed" fill="hsl(var(--success))" stackId="a" />
                    <Bar dataKey="failed" fill="hsl(var(--danger))" stackId="a" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card p-4 lg:col-span-2">
              <h2 className="mb-4 text-sm font-semibold">Peak Speed Progression</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartSeries}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v) => formatSpeed(v)}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: unknown) => [formatSpeed(Number(v) || 0), "Peak Speed"]}
                    />
                    <Line
                      type="monotone"
                      dataKey="peakSpeed"
                      stroke="hsl(var(--accent))"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
