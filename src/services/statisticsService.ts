import { tauriInvoke } from "./tauri";
import { statisticsSchema } from "@/utils/validators";

export interface StatDay {
  date: string;
  downloadedBytes: number;
  completed: number;
  failed: number;
  averageSpeed: number;
  peakSpeed: number;
}

export interface StatisticsData {
  days: StatDay[];
  totalBytes: number;
  completed: number;
  failed: number;
  averageSpeed: number;
  peakSpeed: number;
}

export async function getStatistics(rangeDays: number): Promise<StatisticsData> {
  const raw = await tauriInvoke<unknown>("get_statistics", { rangeDays });
  const parsed = statisticsSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid statistics data returned.");
  return parsed.data;
}

/** Zero-fills missing calendar days so charts stay continuous. */
export function fillDays(days: StatDay[], rangeDays: number): StatDay[] {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const out: StatDay[] = [];
  const today = new Date();
  for (let i = rangeDays - 1; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const existing = byDate.get(key);
    if (existing) {
      out.push(existing);
    } else {
      out.push({
        date: key,
        downloadedBytes: 0,
        completed: 0,
        failed: 0,
        averageSpeed: 0,
        peakSpeed: 0,
      });
    }
  }
  return out;
}
