import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { SetupGuide } from "@/components/setup-guide";
import { todayISO } from "@/lib/dates";
import { ensureStats, loadFriends, loadOwnHabits, loadProfile, requireUser } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) return <SetupGuide />;

  const { user, supabase } = await requireUser();
  if (!user) redirect("/login");

  const profile = await loadProfile(user.id);
  if (!profile) {
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="serif text-3xl">Profile was not created.</h1>
        <p className="mt-3 text-muted">
          Run <code>supabase/schema.sql</code> in the Supabase SQL editor, then refresh this page.
          The script builds your profile.
        </p>
      </main>
    );
  }

  const ready = await ensureStats(profile);
  const today = todayISO(ready.timezone);
  const [habits, examDay, friends] = await Promise.all([
    loadOwnHabits(user.id),
    supabase.from("daily_plans").select("is_exam_day").eq("user_id", user.id).eq("date", today).maybeSingle(),
    loadFriends(),
  ]);
  const requests = friends.cards.filter((card) => card.friendship_status === "pending" && card.direction === "incoming").length;
  return (
    <AppShell profile={ready} habits={habits} exam={Boolean(examDay.data?.is_exam_day)} requests={requests}>
      {children}
    </AppShell>
  );
}
