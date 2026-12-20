import { cache } from "react";
import { addDays, todayISO } from "@/lib/dates";
import { num } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type {
  DailyPlan,
  FriendCard,
  Habit,
  HabitLog,
  PointsDay,
  Profile,
  StudyUnit,
} from "@/lib/types";

function asProfile(row: Profile): Profile {
  return {
    ...row,
    streak_threshold: num(row.streak_threshold),
    reminder_minutes: num(row.reminder_minutes),
    current_streak: num(row.current_streak),
    longest_streak: num(row.longest_streak),
    time_format: row.time_format === "24" ? "24" : row.time_format === "12" ? "12" : undefined,
  };
}

function asPoints(row: PointsDay): PointsDay {
  return {
    ...row,
    points: num(row.points),
    completion_percent: num(row.completion_percent),
    streak_after: num(row.streak_after),
    used_freeze: Boolean(row.used_freeze),
  };
}

function asFriend(row: FriendCard): FriendCard {
  return {
    ...row,
    today_percent: row.today_percent === null ? null : num(row.today_percent),
    today_points: row.today_points === null ? null : num(row.today_points),
    current_streak: row.current_streak === null ? null : num(row.current_streak),
    longest_streak: row.longest_streak === null ? null : num(row.longest_streak),
  };
}

export const requireUser = cache(async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
});

export const loadProfile = cache(async function loadProfile(userId: string) {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  return data ? asProfile(data as Profile) : null;
});

/** Rebuilds materialized streaks once per civil day, then rereads the profile. */
export async function ensureStats(profile: Profile) {
  const today = todayISO(profile.timezone);
  if (profile.stats_through && profile.stats_through >= today) return profile;
  const { supabase } = await requireUser();
  await supabase.rpc("recompute_user_stats", { p_user: profile.id });
  return (await loadProfile(profile.id)) ?? profile;
}

export async function loadDaily(userId: string, date: string) {
  const { supabase } = await requireUser();
  const [habits, logs, plan, points, units] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .lte("starts_on", date)
      .or(`archived_on.is.null,archived_on.gte.${date}`)
      .order("sort_order"),
    supabase.from("habit_logs").select("*").eq("user_id", userId).eq("date", date),
    supabase.from("daily_plans").select("*").eq("user_id", userId).eq("date", date).maybeSingle(),
    supabase.from("points_daily").select("*").eq("user_id", userId).eq("date", date).maybeSingle(),
    supabase
      .from("study_units")
      .select("*")
      .eq("user_id", userId)
      .eq("scheduled_date", date)
      .order("sort_order"),
  ]);

  return {
    habits: (habits.data ?? []) as Habit[],
    logs: (logs.data ?? []) as HabitLog[],
    plan: (plan.data as DailyPlan | null) ?? null,
    points: points.data ? asPoints(points.data as PointsDay) : null,
    units: (units.data ?? []) as StudyUnit[],
  };
}

export async function loadStats(userId: string, today: string) {
  const { supabase } = await requireUser();
  const from = addDays(today, -370);
  const habitFrom = addDays(today, -120);
  const [points, habits, logs, plans] = await Promise.all([
    supabase.from("points_daily").select("*").eq("user_id", userId).gte("date", from).order("date"),
    supabase.from("habits").select("*").eq("user_id", userId).eq("archived", false).order("sort_order"),
    supabase.from("habit_logs").select("*").eq("user_id", userId).gte("date", habitFrom),
    supabase.from("daily_plans").select("*").eq("user_id", userId).gte("date", habitFrom),
  ]);

  return {
    points: ((points.data ?? []) as PointsDay[]).map(asPoints),
    habits: (habits.data ?? []) as Habit[],
    logs: (logs.data ?? []) as HabitLog[],
    plans: (plans.data ?? []) as DailyPlan[],
  };
}

export async function loadFriends() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("friend_overview");
  if (error) return { cards: [] as FriendCard[], error: error.message };
  return { cards: ((data ?? []) as FriendCard[]).map(asFriend), error: null };
}

export async function loadLeaderboard(userId: string, today: string) {
  const { supabase } = await requireUser();
  const from = addDays(today, -370);
  const [points, friends, profile] = await Promise.all([
    supabase.from("points_daily").select("user_id, date, points, completion_percent").gte("date", from),
    supabase.rpc("friend_overview"),
    supabase.from("profiles").select("*").eq("id", userId).single(),
  ]);

  return {
    points: ((points.data ?? []) as Pick<PointsDay, "user_id" | "date" | "points" | "completion_percent">[]).map((row) => ({
      user_id: row.user_id,
      date: row.date,
      points: num(row.points),
      percent: num(row.completion_percent),
    })),
    cards: ((friends.data ?? []) as FriendCard[]).map(asFriend),
    profile: asProfile(profile.data as Profile),
  };
}

export const loadOwnHabits = cache(async function loadOwnHabits(userId: string) {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("habits").select("*").eq("user_id", userId).order("sort_order");
  return (data ?? []) as Habit[];
});

export const loadPlan = cache(async function loadPlan(userId: string) {
  const { supabase } = await requireUser();
  const [plans, units] = await Promise.all([
    supabase.from("daily_plans").select("*").eq("user_id", userId).order("date"),
    supabase.from("study_units").select("*").eq("user_id", userId).order("sort_order"),
  ]);
  return {
    plans: (plans.data ?? []) as DailyPlan[],
    units: (units.data ?? []) as StudyUnit[],
  };
});

export async function loadFriendDetail(username: string) {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, { data: cards }] = await Promise.all([
    supabase.from("profiles").select("*").eq("username", username).maybeSingle(),
    supabase.rpc("friend_overview"),
  ]);

  const card = ((cards ?? []) as FriendCard[]).map(asFriend).find((item) => item.username === username) ?? null;
  if (!profile || !user) {
    return { profile: null as Profile | null, card, habits: [] as Habit[], logs: [] as HabitLog[], points: [] as PointsDay[], today: todayISO() };
  }

  const friend = asProfile(profile as Profile);
  const today = todayISO(friend.timezone);
  const from = addDays(today, -370);
  const [habits, logs, points] = await Promise.all([
    supabase.from("habits").select("*").eq("user_id", friend.id).eq("archived", false).order("sort_order"),
    supabase.from("habit_logs").select("*").eq("user_id", friend.id).eq("date", today),
    supabase.from("points_daily").select("*").eq("user_id", friend.id).gte("date", from),
  ]);

  return {
    profile: friend,
    card,
    habits: (habits.data ?? []) as Habit[],
    logs: (logs.data ?? []) as HabitLog[],
    points: ((points.data ?? []) as PointsDay[]).map(asPoints),
    today,
  };
}
