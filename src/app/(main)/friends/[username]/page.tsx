import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Heatmap } from "@/components/heatmap";
import { ProgressRing } from "@/components/progress-ring";
import { loadFriendDetail, requireUser } from "@/lib/data";
import { formatTime, personName, timeToMinutes } from "@/lib/format";
import { displayName, displayTime, effectiveTarget, isExcluded, toScoreInput } from "@/lib/scoring";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default async function FriendPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  if (!isSupabaseConfigured()) return null;
  const { username } = await params;
  const { user } = await requireUser();
  const detail = await loadFriendDetail(username.toLowerCase());

  if (
    detail.profile &&
    user &&
    detail.profile.id !== user.id &&
    detail.card?.friendship_status !== "accepted"
  ) {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        <Link href="/friends" className="text-sm text-moss-strong">All friends</Link>
        <h1 className="serif text-4xl">@{detail.profile.username}</h1>
        <p className="text-muted">This request is still pending.</p>
      </div>
    );
  }

  if (!detail.profile) {
    if (!detail.card) notFound();
    return (
      <div className="mx-auto max-w-lg space-y-3">
        <Link href="/friends" className="text-sm text-moss-strong">All friends</Link>
        <h1 className="serif text-4xl">@{detail.card.username}</h1>
        <p className="text-muted">This profile is private. You can still be friends. Their habits and percent stay hidden.</p>
      </div>
    );
  }

  const { profile, habits, logs, points, today } = detail;
  const todayPoints = points.find((point) => point.date === today);
  const logByHabit = new Map(logs.map((log) => [log.habit_id, log]));
  const rows = habits
    .filter((habit) => habit.starts_on <= today && !habit.archived)
    .map((habit) => {
      const log = logByHabit.get(habit.id);
      const time = displayTime(habit, today, null);
      return {
        habit,
        log,
        time,
        minutes: time ? timeToMinutes(time) : 24 * 60,
        name: displayName(habit, today),
        excluded: isExcluded(toScoreInput(habit, log), false),
        target: effectiveTarget(habit, habit.target ?? 10),
      };
    })
    .sort((a, b) => a.minutes - b.minutes);

  return (
    <div className="space-y-5">
      <Link href="/friends" className="text-sm text-moss-strong">All friends</Link>
      <header className="flex items-center gap-4">
        <Avatar name={profile.display_name} username={profile.username} url={profile.avatar_url} size={64} />
        <div>
          <h1 className="serif text-4xl">{personName(profile.display_name, profile.username)}</h1>
          <p className="text-sm text-muted">@{profile.username} · {profile.current_streak} day streak</p>
        </div>
        <div className="ml-auto">
          <ProgressRing percent={todayPoints?.completion_percent ?? 0} size={84} />
        </div>
      </header>
      <p className="text-sm text-muted">
        Private habits are not listed. They still count inside the percent. Study plans stay on their account.
      </p>
      <section className="card p-4">
        <Heatmap today={today} points={points} />
      </section>
      <ol className="space-y-2">
        {rows.map((row) => {
          const value = row.log?.value ?? 0;
          const done = row.habit.type === "counter" ? value >= row.target : value >= 1;
          return (
            <li key={row.habit.id} className="card flex items-center gap-3 px-3 py-3">
              <time className="w-16 text-xs text-muted">{row.time ? formatTime(row.time) : "—"}</time>
              <div className="min-w-0 flex-1">
                <p className="truncate">{row.name}</p>
                <p className="text-xs uppercase tracking-wide text-muted">{row.habit.category}</p>
              </div>
              <span className="text-sm text-muted">
                {row.excluded ? "Skipped" : row.habit.type === "counter" ? `${value}/${row.target}` : done ? "Done" : "Open"}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
