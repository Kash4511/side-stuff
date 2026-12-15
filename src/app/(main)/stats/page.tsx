import Link from "next/link";
import { GrowthCharts, type WeekPoint } from "@/components/growth-chart";
import { Heatmap } from "@/components/heatmap";
import { addDays, todayISO, weekRange } from "@/lib/dates";
import { loadProfile, loadStats, requireUser } from "@/lib/data";
import { effectiveTarget, perHabitStreak } from "@/lib/scoring";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Habit, HabitLog } from "@/lib/types";
import { scheduledOn } from "@/lib/weekdays";

export const metadata = { title: "Stats" };

export default async function StatsPage() {
  if (!isSupabaseConfigured()) return null;
  const { user } = await requireUser();
  if (!user) return null;
  const profile = await loadProfile(user.id);
  if (!profile) return null;

  const today = todayISO(profile.timezone);
  const { points, habits, logs, plans } = await loadStats(user.id, today);
  const plansByDate = new Map(plans.map((plan) => [plan.date, plan]));
  const week = weekRange(today, "this");
  const freezes = points.filter(
    (point) => point.used_freeze && point.date >= week.start && point.date < today,
  ).length;
  const recent = points.filter((point) => point.date >= addDays(today, -13) && point.date <= today);

  const streaks = habits
    .map((habit) => ({
      id: habit.id,
      name: habit.name,
      streak: perHabitStreak(
        habit,
        logs.filter((log) => log.habit_id === habit.id),
        plansByDate,
        today,
      ),
    }))
    .filter((item) => item.streak > 0)
    .sort((a, b) => b.streak - a.streak || a.name.localeCompare(b.name));

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="serif text-4xl">Stats</h1>
          <p className="mt-1 text-sm text-muted">Twelve months. Darker green is a fuller day.</p>
        </div>
        <Link href="/summary" className="text-sm text-moss-strong">
          Weekly summary
        </Link>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <Stat label="Current streak" value={`${profile.current_streak} days`} />
        <Stat label="Longest streak" value={`${profile.longest_streak} days`} />
        <Stat
          label="Freeze this week"
          value={freezes > 0 ? "Used" : "1 left"}
        />
      </section>

      <section className="card p-4">
        <Heatmap today={today} points={points} />
      </section>

      <GrowthCharts salah={weeklySeries(habits, logs, today, "salah")} tasks={weeklySeries(habits, logs, today, "task")} />

      <section className="card p-4">
        <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Last 14 days</h2>
        <div className="mt-4 flex h-28 items-end gap-1 border-b border-line">
          {recent.map((point) => (
            <div key={point.date} className="flex h-full min-w-0 flex-1 items-end" title={`${point.date} · ${Math.round(point.completion_percent)}%`}>
              <div className="w-full rounded-t-md bg-moss" style={{ height: `${Math.max(6, point.completion_percent)}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1">
          {recent.map((point) => (
            <span key={`${point.date}-day`} className="min-w-0 flex-1 text-center text-[10px] text-muted">
              {Number(point.date.slice(8))}
            </span>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm uppercase tracking-[0.14em] text-muted">Habit streaks</h2>
        {streaks.length === 0 ? (
          <p className="text-sm text-muted">Check a habit more than once and its streak will show up here.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {streaks.map((item) => (
              <li key={item.id} className="card flex items-center justify-between px-4 py-3">
                <span>{item.name}</span>
                <span className="tabular-nums text-muted">{item.streak} days</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function isSalah(habit: Habit) {
  return Boolean(habit.prayer_key || habit.category === "Prayer");
}

function finished(habit: Habit, log: HabitLog | undefined) {
  if (!log || log.skipped) return false;
  if (habit.type === "counter") return log.value >= effectiveTarget(habit, habit.target ?? 1);
  return log.value >= 1;
}

function weeklySeries(habits: Habit[], logs: HabitLog[], today: string, kind: "salah" | "task"): WeekPoint[] {
  const byHabit = new Map<string, Map<string, HabitLog>>();
  for (const log of logs) {
    const bucket = byHabit.get(log.habit_id) ?? new Map();
    bucket.set(log.date, log);
    byHabit.set(log.habit_id, bucket);
  }

  return Array.from({ length: 8 }, (_, index) => {
    const end = addDays(today, -(7 - index) * 7);
    const start = addDays(end, -6);
    let done = 0;
    let total = 0;
    for (let offset = 0; offset < 7; offset += 1) {
      const date = addDays(start, offset);
      if (date > today) continue;
      for (const habit of habits) {
        if (!scheduledOn(habit, date)) continue;
        if (habit.archived_on && habit.archived_on < date) continue;
        if (kind === "salah" ? !isSalah(habit) : isSalah(habit)) continue;
        total += 1;
        if (finished(habit, byHabit.get(habit.id)?.get(date))) done += 1;
      }
    }
    const [year, month, day] = end.split("-").map(Number);
    const label = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    return { label, percent: total === 0 ? null : Math.round((100 * done) / total) };
  });
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="serif mt-2 text-3xl">{value}</p>
    </div>
  );
}
