import { mondayIndex } from "@/lib/dates";
import type { Habit } from "@/lib/types";

export const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export const REPEAT_OPTIONS = [
  { days: 7, label: "Every day" },
  { days: 6, label: "6 days a week" },
  { days: 5, label: "5 days a week" },
  { days: 4, label: "4 days a week" },
  { days: 3, label: "3 times a week" },
  { days: 2, label: "Twice a week" },
  { days: 1, label: "Once a week" },
] as const;

const STORAGE = "streaks-weekdays";

export function bitForDate(iso: string) {
  return 1 << mondayIndex(iso);
}

export function daysFromMask(mask: number) {
  const days: number[] = [];
  for (let index = 0; index < 7; index += 1) {
    if (mask & (1 << index)) days.push(index);
  }
  return days;
}

export function maskFromDays(days: number[]) {
  return days.reduce((mask, day) => mask | (1 << day), 0);
}

export function repeatLabel(mask: number) {
  const count = daysFromMask(mask).length;
  if (count >= 7) return "Every day";
  if (count === 1) return "Once a week";
  if (count === 2) return "Twice a week";
  if (count === 3) return "3 times a week";
  return `${count} days a week`;
}

export function defaultMask(days: number, anchorDate: string) {
  if (days >= 7) return 127;
  const start = mondayIndex(anchorDate);
  const picked = Array.from({ length: Math.max(1, days) }, (_, index) => (start + index) % 7);
  return maskFromDays(picked);
}

export function readLocalWeekdays(userId: string) {
  if (typeof window === "undefined") return {} as Record<string, number>;
  try {
    const raw = localStorage.getItem(`${STORAGE}:${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const masks: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed)) {
      const mask = Number(value);
      if (mask >= 1 && mask <= 127) masks[id] = mask;
    }
    return masks;
  } catch {
    return {};
  }
}

export function writeLocalWeekday(userId: string, habitId: string, mask: number) {
  const masks = readLocalWeekdays(userId);
  masks[habitId] = mask;
  localStorage.setItem(`${STORAGE}:${userId}`, JSON.stringify(masks));
}

export function weekdaysOf(habit: Pick<Habit, "id" | "weekdays">, local?: Record<string, number>) {
  if (typeof habit.weekdays === "number" && habit.weekdays >= 1 && habit.weekdays <= 127) return habit.weekdays;
  const stored = local?.[habit.id];
  if (stored) return stored;
  return 127;
}

export function scheduledOn(
  habit: Pick<Habit, "id" | "weekdays" | "starts_on" | "archived_on">,
  date: string,
  local?: Record<string, number>,
) {
  if (habit.starts_on > date) return false;
  if (habit.archived_on && habit.archived_on < date) return false;
  return (weekdaysOf(habit, local) & bitForDate(date)) !== 0;
}
