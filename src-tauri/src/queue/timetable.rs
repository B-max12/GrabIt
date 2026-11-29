use chrono::{Datelike, Local, Timelike, Weekday};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ScheduleMode {
    Full,
    Limited,
    Paused,
}

impl Default for ScheduleMode {
    fn default() -> Self {
        Self::Full
    }
}

/// 7-day schedule grid (Monday through Sunday), each with 24 hourly slots
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ScheduleGrid {
    pub mon: Vec<ScheduleMode>,
    pub tue: Vec<ScheduleMode>,
    pub wed: Vec<ScheduleMode>,
    pub thu: Vec<ScheduleMode>,
    pub fri: Vec<ScheduleMode>,
    pub sat: Vec<ScheduleMode>,
    pub sun: Vec<ScheduleMode>,
}

impl Default for ScheduleGrid {
    fn default() -> Self {
        Self {
            mon: vec![ScheduleMode::Full; 24],
            tue: vec![ScheduleMode::Full; 24],
            wed: vec![ScheduleMode::Full; 24],
            thu: vec![ScheduleMode::Full; 24],
            fri: vec![ScheduleMode::Full; 24],
            sat: vec![ScheduleMode::Full; 24],
            sun: vec![ScheduleMode::Full; 24],
        }
    }
}

impl ScheduleGrid {
    pub fn current_mode(&self) -> ScheduleMode {
        let now = Local::now();
        let hour = (now.hour() as usize).min(23);
        self.mode_at(now.weekday(), hour)
    }

    pub fn mode_at(&self, weekday: Weekday, hour: usize) -> ScheduleMode {
        let h = hour.min(23);
        let day_slots = match weekday {
            Weekday::Mon => &self.mon,
            Weekday::Tue => &self.tue,
            Weekday::Wed => &self.wed,
            Weekday::Thu => &self.thu,
            Weekday::Fri => &self.fri,
            Weekday::Sat => &self.sat,
            Weekday::Sun => &self.sun,
        };
        day_slots.get(h).copied().unwrap_or(ScheduleMode::Full)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_schedule_grid_default_full() {
        let grid = ScheduleGrid::default();
        assert_eq!(grid.mon.len(), 24);
        assert_eq!(grid.sun.len(), 24);
        assert_eq!(grid.mode_at(Weekday::Wed, 14), ScheduleMode::Full);
    }

    #[test]
    fn test_schedule_grid_serialization() {
        let mut grid = ScheduleGrid::default();
        grid.mon[2] = ScheduleMode::Paused;
        grid.fri[18] = ScheduleMode::Limited;

        let json = serde_json::to_string(&grid).unwrap();
        let parsed: ScheduleGrid = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed.mon[2], ScheduleMode::Paused);
        assert_eq!(parsed.fri[18], ScheduleMode::Limited);
        assert_eq!(parsed.fri[19], ScheduleMode::Full);
    }
}
