import { SettingsView } from "@/components/settings-view";
import { loadProfile, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Habit } from "@/lib/types";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  if (!isSupabaseConfigured()) return null;
  const { user } = await requireUser();
  if (!user) return null;
  const profile = await loadProfile(user.id);
  if (!profile) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("habits")
    .select("*")
    .eq("user_id", user.id)
    .eq("archived", false)
    .order("sort_order");

  return <SettingsView profile={profile} habits={(data ?? []) as Habit[]} />;
}
