import type { SupabaseClient } from "@supabase/supabase-js";

const FRESH = 2 * 60 * 60 * 1000;

/** Drop the seeded timetable on an account that was just created and has not been used yet. */
export async function blankFreshAccount(supabase: SupabaseClient, userId: string) {
  const { data: profile } = await supabase.from("profiles").select("created_at").eq("id", userId).maybeSingle();
  const created = profile?.created_at ? new Date(profile.created_at).getTime() : 0;
  if (!created || Date.now() - created > FRESH) return;

  const { count } = await supabase.from("habit_logs").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if ((count ?? 0) > 0) return;

  await supabase.from("habits").delete().eq("user_id", userId);
  await supabase.from("daily_plans").delete().eq("user_id", userId);
  await supabase.from("study_units").delete().eq("user_id", userId);
  await supabase.from("profiles").update({ exam_date: null }).eq("id", userId);
}
