import { DailyBoard } from "@/components/daily-board";
import { clampToRecent, recentDays, todayISO } from "@/lib/dates";
import { loadDaily, loadProfile, requireUser } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string }>;
}) {
  if (!isSupabaseConfigured()) return null;
  const { user } = await requireUser();
  if (!user) return null;
  const profile = await loadProfile(user.id);
  if (!profile) return null;

  const today = todayISO(profile.timezone);
  const { d } = await searchParams;
  const date = clampToRecent(d, today);
  const daily = await loadDaily(user.id, date);
  const stamp = [
    date,
    profile.current_streak,
    daily.points?.points ?? 0,
    daily.points?.completion_percent ?? 0,
    daily.logs.map((log) => `${log.habit_id}:${log.value}:${log.skipped}`).join("|"),
    daily.plan?.main_done,
    daily.plan?.extra_done,
    daily.plan?.job_target,
    daily.units.map((unit) => `${unit.id}:${unit.status}`).join("|"),
  ].join("~");

  return (
    <DailyBoard
      key={stamp}
      profile={profile}
      date={date}
      today={today}
      days={recentDays(today)}
      habits={daily.habits}
      logs={daily.logs}
      plan={daily.plan}
      points={daily.points}
      units={daily.units}
    />
  );
}
