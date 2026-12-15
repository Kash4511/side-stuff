import { addDays, isFriday, mondayIndex } from "@/lib/dates";
import { scheduledOn } from "@/lib/weekdays";
import { normalizeTime } from "@/lib/format";
import type { Habit, HabitLog, PrayerTimings } from "@/lib/types";

/**
 * Mirrors recompute_user_stats in supabase/schema.sql.
 * The database is canonical; this copy drives the instant progress ring.
 *
 * Checkbox: 10 points, ratio 1 or 0.
 * Counter: ratio = min(value / target, 1), points = round(ratio * 10).
 * Jobs counters use the day's job target instead of the habit's default.
 * Skipped habits, and exam-day auto-skips, leave both the numerator and the denominator.
 * +20 for a fully complete day. +2 per current streak day, capped at 30.
 */

export type ScoreInput = {
  type: "checkbox" | "counter";
  category: string;
  target: number | null;
  skipOnExam: boolean;
  value: number;
  skipped: boolean;
  hasLog: boolean;
};

export function isExcluded(habit: ScoreInput, exam: boolean): boolean {
  if (habit.skipped) return true;
  if (habit.skipOnExam && exam && (!habit.hasLog || habit.skipped)) return true;
  return false;
}

export function habitRatio(habit: ScoreInput, jobTarget: number): number {
  if (habit.type === "counter") {
    const target = habit.category === "Jobs" ? jobTarget : (habit.target ?? 1);
    return Math.min(habit.value / Math.max(target, 1), 1);
  }
  return habit.value >= 1 ? 1 : 0;
}

export function scoreCounted(
  habits: ScoreInput[],
  exam: boolean,
  jobTarget: number,
): { percent: number; basePoints: number; full: boolean; countable: number } {
  const counted = habits.filter((habit) => !isExcluded(habit, exam));
  if (counted.length === 0) {
    return { percent: 0, basePoints: 0, full: false, countable: 0 };
  }

  let ratioSum = 0;
  let basePoints = 0;
  let full = true;
  for (const habit of counted) {
    const ratio = habitRatio(habit, jobTarget);
    ratioSum += ratio;
    basePoints += habit.type === "counter" ? Math.round(ratio * 10) : ratio >= 1 ? 10 : 0;
    if (ratio < 1) full = false;
  }

  const percent = Math.round((10000 * ratioSum) / counted.length) / 100;
  return { percent, basePoints, full, countable: counted.length };
}

export function withStreakBonus(basePoints: number, full: boolean, streak: number): number {
  return basePoints + (full ? 20 : 0) + Math.min(Math.max(streak, 0) * 2, 30);
}

export function heatLevel(percent: number | null): 0 | 1 | 2 | 3 | 4 | null {
  if (percent === null || Number.isNaN(percent)) return null;
  if (percent <= 0) return 0;
  if (percent < 40) return 1;
  if (percent < 70) return 2;
  if (percent < 90) return 3;
  return 4;
}

export type HeatCell = {
  date: string;
  percent: number | null;
  freeze: boolean;
  inRange: boolean;
};

export type HeatWeek = {
  days: HeatCell[];
  label: string;
};

export function buildHeatmap(
  today: string,
  values: Map<string, { percent: number; freeze: boolean }>,
): HeatWeek[] {
  const roughStart = addMonthsSafe(today, -12);
  const start = addDays(roughStart, -mondayIndex(roughStart));
  const end = addDays(today, 6 - mondayIndex(today));
  const weeks: HeatWeek[] = [];
  let cursor = start;
  let previousMonth = "";

  while (cursor <= end) {
    const days: HeatCell[] = [];
    for (let i = 0; i < 7; i += 1) {
      const date = addDays(cursor, i);
      const value = values.get(date);
      const future = date > today;
      days.push({
        date,
        percent: future ? null : (value?.percent ?? null),
        freeze: value?.freeze ?? false,
        inRange: !future && date >= addMonthsSafe(today, -12),
      });
    }
    const month = cursor.slice(0, 7);
    const showLabel = cursor.slice(8, 10) <= "07" && month !== previousMonth;
    if (showLabel) previousMonth = month;
    weeks.push({
      days,
      label: showLabel
        ? new Date(Date.UTC(Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)) - 1, 1))
            .toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })
        : "",
    });
    cursor = addDays(cursor, 7);
    if (weeks.length > 60) break;
  }

  return weeks;
}

function addMonthsSafe(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, day)).toISOString().slice(0, 10);
}

export function displayName(habit: Pick<Habit, "name" | "friday_label">, iso: string): string {
  if (isFriday(iso) && habit.friday_label) return habit.friday_label;
  return habit.name;
}

export function displayTime(
  habit: Pick<Habit, "planned_time" | "friday_time" | "prayer_key">,
  iso: string,
  prayer: PrayerTimings | null,
): string | null {
  // Friday keeps the shifted Jumu'ah / lunch / nap times even when the API is up.
  if (isFriday(iso) && habit.friday_time) return habit.friday_time;
  const key = habit.prayer_key as keyof PrayerTimings | null;
  const live = key ? prayer?.[key] : undefined;
  if (live) return normalizeTime(live);
  return habit.planned_time;
}

export function effectiveTarget(habit: Pick<Habit, "category" | "target">, jobTarget: number): number {
  if (habit.category === "Jobs") return Math.max(jobTarget, 1);
  return Math.max(habit.target ?? 1, 1);
}

type PlanSlice = { is_exam_day: boolean; job_target: number };

export function perHabitStreak(
  habit: Pick<Habit, "id" | "type" | "category" | "target" | "skip_on_exam" | "starts_on" | "archived_on" | "weekdays">,
  logs: Pick<HabitLog, "date" | "value" | "skipped">[],
  plans: Map<string, PlanSlice>,
  today: string,
): number {
  const byDate = new Map(logs.map((log) => [log.date, log]));

  const doneOn = (date: string) => {
    const log = byDate.get(date);
    const plan = plans.get(date);
    const skipped =
      Boolean(log?.skipped) ||
      (habit.skip_on_exam && Boolean(plan?.is_exam_day) && (!log || log.skipped));
    if (skipped) return "skip" as const;
    const value = log?.value ?? 0;
    const target = effectiveTarget(habit, plan?.job_target ?? habit.target ?? 1);
    const complete = habit.type === "counter" ? value >= target : value >= 1;
    return complete ? ("done" as const) : ("miss" as const);
  };

  // An unfinished today does not wipe the streak. A finished today extends it.
  let cursor = today;
  if (doneOn(today) === "miss") cursor = addDays(today, -1);

  let streak = 0;
  for (let i = 0; i < 400; i += 1) {
    if (cursor < habit.starts_on) break;
    if (!scheduledOn(habit, cursor)) {
      cursor = addDays(cursor, -1);
      continue;
    }
    const state = doneOn(cursor);
    if (state === "skip") {
      cursor = addDays(cursor, -1);
      continue;
    }
    if (state === "miss") break;
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export type StreakRun = { start: string; end: string; length: number };

export function streakRuns(
  rows: { date: string; streak_after: number; used_freeze: boolean }[],
): StreakRun[] {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const runs: StreakRun[] = [];
  let current: StreakRun | null = null;

  for (const row of sorted) {
    const alive = row.streak_after > 0;
    if (!alive) {
      if (current) runs.push(current);
      current = null;
      continue;
    }
    if (!current) {
      current = { start: row.date, end: row.date, length: row.streak_after };
      continue;
    }
    current.end = row.date;
    current.length = Math.max(current.length, row.streak_after);
  }

  if (current) runs.push(current);
  return runs.filter((run) => run.length > 0);
}

export function toScoreInput(
  habit: Habit,
  log: HabitLog | undefined,
): ScoreInput {
  return {
    type: habit.type,
    category: habit.category,
    target: habit.target,
    skipOnExam: habit.skip_on_exam,
    value: log?.value ?? 0,
    skipped: log?.skipped ?? false,
    hasLog: Boolean(log),
  };
}
