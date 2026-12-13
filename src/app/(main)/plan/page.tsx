import { PlanBoard } from "@/components/plan-board";
import { todayISO } from "@/lib/dates";
import { loadOwnHabits, loadPlan, loadProfile, requireUser } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Plan" };

export default async function PlanPage({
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
  const selected = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today;
  const [{ plans, units }, habits] = await Promise.all([loadPlan(user.id), loadOwnHabits(user.id)]);

  return <PlanBoard userId={user.id} today={today} selected={selected} plans={plans} units={units} habits={habits} />;
}
