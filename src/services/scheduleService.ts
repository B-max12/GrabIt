import { tauriInvoke } from "./tauri";
import type { ScheduleGrid } from "@/types/schedule";

export async function setScheduleGrid(grid: ScheduleGrid | null): Promise<void> {
  await tauriInvoke<void>("set_schedule_grid", { grid });
}

export async function getScheduleGrid(): Promise<ScheduleGrid | null> {
  return tauriInvoke<ScheduleGrid | null>("get_schedule_grid");
}

export async function setAltSpeedLimit(limitBytes: number): Promise<void> {
  await tauriInvoke<void>("set_alt_speed_limit", { limitBytes });
}

export async function getAltSpeedLimit(): Promise<number> {
  return tauriInvoke<number>("get_alt_speed_limit");
}
