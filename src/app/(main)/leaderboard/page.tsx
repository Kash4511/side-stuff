import { LeaderboardView } from "@/components/leaderboard-view";
import { todayISO } from "@/lib/dates";
import { loadLeaderboard, loadProfile, requireUser } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Ranks" };

export default async function LeaderboardPage() {
  if (!isSupabaseConfigured()) return null;
  const { user } = await requireUser();
  if (!user) return null;
  const profile = await loadProfile(user.id);
  if (!profile) return null;
  const today = todayISO(profile.timezone);
  const board = await loadLeaderboard(user.id, today);
  return (
    <LeaderboardView
      profile={board.profile}
      cards={board.cards}
      points={board.points}
      today={today}
    />
  );
}
