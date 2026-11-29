export type ScheduleMode = "full" | "limited" | "paused";

export interface ScheduleGrid {
  mon: ScheduleMode[];
  tue: ScheduleMode[];
  wed: ScheduleMode[];
  thu: ScheduleMode[];
  fri: ScheduleMode[];
  sat: ScheduleMode[];
  sun: ScheduleMode[];
}

export function createDefaultScheduleGrid(): ScheduleGrid {
  return {
    mon: Array(24).fill("full"),
    tue: Array(24).fill("full"),
    wed: Array(24).fill("full"),
    thu: Array(24).fill("full"),
    fri: Array(24).fill("full"),
    sat: Array(24).fill("full"),
    sun: Array(24).fill("full"),
  };
}

export interface RoutingRule {
  id: string;
  name: string;
  enabled: boolean;
  matchCategory?: string | null;
  matchExtensions: string[];
  targetDir: string;
}
