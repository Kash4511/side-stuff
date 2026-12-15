import Link from "next/link";
import { addDays, formatPretty, todayISO, weekRange } from "@/lib/dates";
import { loadProfile, loadStats, requireUser } from "@/lib/data";
import { habitRatio, isExcluded, streakRuns, toScoreInput } from "@/lib/scoring";
import { scheduledOn } from "@/lib/weekdays";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Summary" };

export default async function SummaryPage() {
  if (!isSupabaseConfigured()) return null;
  const { user } = await requireUser();
  if (!user) return null;
  const profile = await loadProfile(user.id);
  if (!profile) return null;

  const today = todayISO(profile.timezone);
  const { points, habits, logs, plans } = await loadStats(user.id, today);
  const week = weekRange(today, "this");
  const weekPoints = points.filter((point) => point.date >= week.start && point.date <= today);
  const best = [...weekPoints].sort(
    (a, b) => b.completion_percent - a.completion_percent || b.points - a.points,
  )[0];

  const weakest = weakestHabit(habits, logs, plans, today);
  const runs = streakRuns(points).slice(-6).reverse();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <Link href="/stats" className="text-sm text-moss-strong">
          Back to stats
        </Link>
        <h1 className="serif mt-2 text-4xl">This week</h1>
        <p className="mt-1 text-sm text-muted">
          {formatPretty(week.start)} – {formatPretty(today)}
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2">
        <article className="card p-4">
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Best day</p>
          <p className="serif mt-2 text-3xl">{best ? formatPretty(best.date) : "—"}</p>
          <p className="text-sm text-muted">{best ? `${Math.round(best.completion_percent)}% complete` : "No days scored yet."}</p>
        </article>
        <article className="card p-4">
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Weakest habit</p>
          <p className="serif mt-2 text-3xl">{weakest ? weakest.name : "—"}</p>
          <p className="text-sm text-muted">
            {weakest ? `${Math.round(weakest.ratio * 100)}% over the last 30 days` : "Need a few more logged days."}
          </p>
        </article>
      </section>

      <section>
        <h2 className="mb-2 text-sm uppercase tracking-[0.14em] text-muted">Streak history</h2>
        {runs.length === 0 ? (
          <p className="text-sm text-muted">A streak starts once a day clears {profile.streak_threshold}%.</p>
        ) : (
          <ul className="space-y-2">
            {runs.map((run) => (
              <li key={`${run.start}-${run.end}`} className="card flex items-center justify-between px-4 py-3 text-sm">
                <span>
                  {formatPretty(run.start)} – {formatPretty(run.end)}
                </span>
                <span className="tabular-nums text-muted">{run.length} days</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function weakestHabit(
  habits: Awaited<ReturnType<typeof loadStats>>["habits"],
  logs: Awaited<ReturnType<typeof loadStats>>["logs"],
  plans: Awaited<ReturnType<typeof loadStats>>["plans"],
  today: string,
) {
  const start = addDays(today, -29);
  const planByDate = new Map(plans.map((plan) => [plan.date, plan]));
  const logsByHabit = new Map<string, Map<string, (typeof logs)[number]>>();
  for (const log of logs) {
    const bucket = logsByHabit.get(log.habit_id) ?? new Map();
    bucket.set(log.date, log);
    logsByHabit.set(log.habit_id, bucket);
  }

  let worst: { name: string; ratio: number } | null = null;
  for (const habit of habits) {
    let sum = 0;
    let count = 0;
    const bucket = logsByHabit.get(habit.id);
    for (let offset = 0; offset < 30; offset += 1) {
      const date = addDays(start, offset);
      if (date > today || !scheduledOn(habit, date)) continue;
      const plan = planByDate.get(date);
      const input = toScoreInput(habit, bucket?.get(date));
      if (isExcluded(input, Boolean(plan?.is_exam_day))) continue;
      sum += habitRatio(input, plan?.job_target ?? 10);
      count += 1;
    }
    if (count < 3) continue;
    const ratio = sum / count;
    if (!worst || ratio < worst.ratio) worst = { name: habit.name, ratio };
  }
  return worst;
}
