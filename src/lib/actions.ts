"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { blankFreshAccount } from "@/lib/blank-account";
import { addDays, isFriday, todayISO } from "@/lib/dates";
import { normalizeTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { AsrMethod, HabitType, TimeFormat, Visibility } from "@/lib/types";

async function context() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

function refresh() {
  revalidatePath("/", "layout");
}

function refreshPlan() {
  revalidatePath("/plan");
  revalidatePath("/");
}

export async function saveLog(input: {
  habitId: string;
  date: string;
  value: number;
  skipped: boolean;
}) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." as const };

  const { error } = await supabase.from("habit_logs").upsert(
    {
      habit_id: input.habitId,
      user_id: user.id,
      date: input.date,
      value: Math.max(0, Math.round(input.value)),
      skipped: input.skipped,
    },
    { onConflict: "habit_id,date" },
  );
  if (error) return { error: error.message };

  const [{ data: profile }, { data: points }] = await Promise.all([
    supabase.from("profiles").select("current_streak, longest_streak").eq("id", user.id).single(),
    supabase
      .from("points_daily")
      .select("points, completion_percent")
      .eq("user_id", user.id)
      .eq("date", input.date)
      .maybeSingle(),
  ]);

  refresh();
  return {
    streak: profile?.current_streak ?? 0,
    longest: profile?.longest_streak ?? 0,
    points: Number(points?.points ?? 0),
    percent: Number(points?.completion_percent ?? 0),
  };
}

export async function updateProfile(input: {
  username: string;
  display_name: string;
  avatar_url: string;
  city: string;
  country: string;
  asr_method: AsrMethod;
  visibility: Visibility;
  streak_threshold: number;
  timezone: string;
  exam_date: string;
  reminder_enabled: boolean;
  reminder_minutes: number;
  time_format: TimeFormat;
}) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };

  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return { error: "Username must be 3–20 characters: letters, numbers, underscore." };
  }

  const timezone = input.timezone.trim() || "Asia/Kolkata";
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
  } catch {
    return { error: "That timezone is not recognized. Try Asia/Kolkata." };
  }

  const row = {
    username,
    display_name: input.display_name.trim() || username,
    avatar_url: input.avatar_url.trim() || null,
    city: input.city.trim() || "Hyderabad",
    country: input.country.trim() || "India",
    asr_method: input.asr_method,
    visibility: input.visibility,
    streak_threshold: Math.min(100, Math.max(1, Math.round(input.streak_threshold))),
    timezone,
    exam_date: /^\d{4}-\d{2}-\d{2}$/.test(input.exam_date) ? input.exam_date : null,
    reminder_enabled: input.reminder_enabled,
    reminder_minutes: Math.min(120, Math.max(1, Math.round(input.reminder_minutes))),
    time_format: input.time_format === "24" ? "24" : "12",
  };
  let { error } = await supabase.from("profiles").update(row).eq("id", user.id);
  let timeFormatSaved = true;
  if (error && /time_format/i.test(error.message)) {
    timeFormatSaved = false;
    const { time_format: _clock, ...rest } = row;
    ({ error } = await supabase.from("profiles").update(rest).eq("id", user.id));
  }

  if (error) {
    if (error.code === "23505") return { error: "That username is taken." };
    return { error: error.message };
  }

  await supabase.rpc("recompute_user_stats", { p_user: user.id });
  refresh();
  return { ok: true as const, timeFormatSaved };
}

export async function saveHabit(input: {
  id?: string;
  name: string;
  category: string;
  type: HabitType;
  target: number | null;
  planned_time: string | null;
  visible_to_friends: boolean;
  skip_on_exam: boolean;
}) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };

  const name = input.name.trim();
  if (!name) return { error: "Give the habit a name." };
  const target = input.type === "counter" ? Math.max(1, input.target ?? 1) : null;
  const planned = input.planned_time?.trim() || null;

  if (input.id) {
    const { error } = await supabase
      .from("habits")
      .update({
        name,
        category: input.category,
        type: input.type,
        target,
        planned_time: planned,
        visible_to_friends: input.visible_to_friends,
        skip_on_exam: input.skip_on_exam,
      })
      .eq("id", input.id)
      .eq("user_id", user.id);
    if (error) return { error: error.message };
  } else {
    const { data: profile } = await supabase
      .from("profiles")
      .select("timezone")
      .eq("id", user.id)
      .single();
    const { data: existing } = await supabase
      .from("habits")
      .select("sort_order")
      .eq("user_id", user.id)
      .order("sort_order", { ascending: false })
      .limit(1);
    const sort = (existing?.[0]?.sort_order ?? 0) + 10;
    const { error } = await supabase.from("habits").insert({
      user_id: user.id,
      name,
      category: input.category,
      type: input.type,
      target,
      planned_time: planned,
      visible_to_friends: input.visible_to_friends,
      skip_on_exam: input.skip_on_exam,
      sort_order: sort,
      starts_on: todayISO(profile?.timezone ?? "Asia/Kolkata"),
    });
    if (error) return { error: error.message };
  }

  refresh();
  return { ok: true as const };
}

export async function archiveHabit(id: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).single();
  const { error } = await supabase
    .from("habits")
    .update({
      archived: true,
      archived_on: todayISO(profile?.timezone ?? "Asia/Kolkata"),
    })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { error: error.message };
  refresh();
  return { ok: true as const };
}

function weekdayMask(value: number) {
  const mask = Math.round(value);
  if (mask >= 1 && mask <= 127) return mask;
  return 127;
}

async function storeWeekdays(
  supabase: Awaited<ReturnType<typeof context>>["supabase"],
  id: string,
  userId: string,
  mask: number,
) {
  const { error } = await supabase.from("habits").update({ weekdays: mask }).eq("id", id).eq("user_id", userId);
  if (!error) return true;
  if (/weekdays/i.test(error.message)) return false;
  return { error: error.message };
}

export async function saveDayBlock(input: {
  id?: string;
  date: string;
  name: string;
  time: string;
  onlyThisDay: boolean;
  weekdays: number;
}) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { error: "Pick a day first." };
  const name = input.name.trim();
  if (!name) return { error: "Give the block a name." };
  const planned = normalizeTime(input.time);
  if (!/^\d{2}:\d{2}:\d{2}$/.test(planned)) return { error: "Use a time like 07:45." };
  const mask = input.onlyThisDay ? 127 : weekdayMask(input.weekdays);

  if (input.id) {
    const { data: habit } = await supabase
      .from("habits")
      .select("friday_time, starts_on, archived_on")
      .eq("id", input.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!habit) return { error: "That block is gone." };
    const oneDay = Boolean(habit.archived_on && habit.starts_on === habit.archived_on);
    const patch: {
      name: string;
      planned_time?: string;
      friday_time?: string;
      archived?: boolean;
      archived_on?: string | null;
      starts_on?: string;
    } = { name };
    if (!input.onlyThisDay && !oneDay && isFriday(input.date) && habit.friday_time) patch.friday_time = planned;
    else patch.planned_time = planned;
    if (input.onlyThisDay) {
      patch.starts_on = input.date;
      patch.archived = true;
      patch.archived_on = input.date;
    } else if (oneDay) {
      patch.archived = false;
      patch.archived_on = null;
      patch.starts_on = input.date;
    }
    const { error } = await supabase.from("habits").update(patch).eq("id", input.id).eq("user_id", user.id);
    if (error) return { error: error.message };
    const saved = await storeWeekdays(supabase, input.id, user.id, mask);
    if (typeof saved !== "boolean") return saved;
    refresh();
    return { ok: true as const, id: input.id, weekdaysSaved: saved };
  }

  const { data: existing } = await supabase
    .from("habits")
    .select("sort_order")
    .eq("user_id", user.id)
    .order("sort_order", { ascending: false })
    .limit(1);
  const row = {
    user_id: user.id,
    name,
    category: "Plan",
    type: "checkbox" as const,
    planned_time: planned,
    visible_to_friends: true,
    skip_on_exam: false,
    sort_order: (existing?.[0]?.sort_order ?? 0) + 10,
    starts_on: input.date,
    archived: input.onlyThisDay,
    archived_on: input.onlyThisDay ? input.date : null,
  };
  let inserted = await supabase.from("habits").insert({ ...row, weekdays: mask }).select("id").single();
  let weekdaysSaved = true;
  if (inserted.error && /weekdays/i.test(inserted.error.message)) {
    weekdaysSaved = false;
    inserted = await supabase.from("habits").insert(row).select("id").single();
  }
  if (inserted.error || !inserted.data) return { error: inserted.error?.message ?? "Could not add that task." };
  refresh();
  return { ok: true as const, id: inserted.data.id as string, weekdaysSaved };
}

export async function removeDayBlock(id: string, date: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const { data: habit } = await supabase
    .from("habits")
    .select("starts_on, archived_on")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!habit) return { error: "That block is gone." };
  const { error } = await supabase
    .from("habits")
    .update({ archived: true, archived_on: addDays(date, -1) })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { error: error.message };
  refresh();
  return { ok: true as const };
}

export async function reorderHabits(orderedIds: string[]) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase.from("habits").update({ sort_order: (index + 1) * 10 }).eq("id", id).eq("user_id", user.id),
    ),
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) return { error: failed.error.message };
  refresh();
  return { ok: true as const };
}

export async function searchUsers(query: string) {
  const { supabase, user } = await context();
  if (!user) return { results: [], error: "Not signed in." };
  const { data, error } = await supabase.rpc("search_users", { q: query });
  if (error) return { results: [], error: error.message };
  return { results: data ?? [] };
}

export async function addFriendByUsername(raw: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const username = raw.trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return { error: "That link is not a username." };

  const { data: me } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  if (me?.username === username) return { error: "That's your own link." };

  const { data, error } = await supabase.rpc("search_users", { q: username });
  if (error) return { error: error.message };
  const match = ((data ?? []) as { id: string; username: string }[]).find((row) => row.username === username);
  if (!match) return { error: "No one uses that username." };
  return sendFriendRequest(match.id);
}

export async function sendFriendRequest(addresseeId: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const { error } = await supabase.from("friendships").insert({
    requester_id: user.id,
    addressee_id: addresseeId,
    status: "pending",
  });
  if (error) {
    if (error.code === "23505") return { error: "A request already exists." };
    return { error: error.message };
  }
  refresh();
  return { ok: true as const };
}

async function friendshipWith(friendId: string) {
  const { supabase, user } = await context();
  if (!user) return { supabase, user, row: null };
  const { data } = await supabase.from("friendships").select("id, requester_id, addressee_id, status");
  const row = (data ?? []).find(
    (item) => item.requester_id === friendId || item.addressee_id === friendId,
  );
  return { supabase, user, row: row ?? null };
}

export async function respondToRequest(friendId: string, accept: boolean) {
  const { supabase, user, row } = await friendshipWith(friendId);
  if (!user) return { error: "Not signed in." };
  if (!row) return { error: "Request not found." };

  if (!accept) {
    const { error } = await supabase.from("friendships").delete().eq("id", row.id);
    if (error) return { error: error.message };
    refresh();
    return { ok: true as const };
  }

  if (row.addressee_id !== user.id) return { error: "Only the recipient can accept." };
  const { error } = await supabase.from("friendships").update({ status: "accepted" }).eq("id", row.id);
  if (error) return { error: error.message };
  refresh();
  return { ok: true as const };
}

export async function removeFriend(friendId: string) {
  return respondToRequest(friendId, false);
}

export async function linkDemoFriends() {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const { data, error } = await supabase.rpc("link_demo_friends");
  if (error) return { error: error.message };
  refresh();
  return { ok: true as const, linked: data as number };
}

export async function savePlan(input: {
  date: string;
  main_study: string;
  extra_task: string;
  notes: string;
  job_target: number;
  is_exam_day: boolean;
  main_done: boolean;
  extra_done: boolean;
}) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };

  const row = {
    user_id: user.id,
    date: input.date,
    main_study: input.main_study.trim(),
    extra_task: input.extra_task.trim(),
    notes: input.notes.trim(),
    job_target: Math.max(0, Math.round(input.job_target)),
    is_exam_day: input.is_exam_day,
    main_done: input.main_done,
    extra_done: input.extra_done,
  };

  const { data: existing } = await supabase
    .from("daily_plans")
    .select("id")
    .eq("user_id", user.id)
    .eq("date", input.date)
    .maybeSingle();

  const { error } = existing
    ? await supabase.from("daily_plans").update(row).eq("id", existing.id)
    : await supabase.from("daily_plans").insert(row);

  if (error) return { error: error.message };
  refresh();
  return { ok: true as const };
}

function labelParts(label: string) {
  return label.split(/\s*\+\s*/).map((part) => part.trim()).filter(Boolean);
}

function withoutCode(label: string, code: string) {
  const list = labelParts(label);
  if (!list.includes(code)) return label.trim();
  return list.filter((part) => part !== code).join(" + ");
}

function withCode(label: string, code: string) {
  const trimmed = label.trim();
  if (!trimmed) return code;
  const list = labelParts(trimmed);
  if (list.includes(code)) return list.join(" + ");
  return [...list, code].join(" + ");
}

function renameCode(label: string, from: string, to: string) {
  const list = labelParts(label);
  if (!list.includes(from)) return label.trim();
  return list.map((part) => (part === from ? to : part)).join(" + ");
}

async function writeFocus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  date: string,
  mainStudy: string,
) {
  const { data: plan } = await supabase.from("daily_plans").select("id").eq("user_id", userId).eq("date", date).maybeSingle();
  if (plan) {
    const { error } = await supabase.from("daily_plans").update({ main_study: mainStudy }).eq("id", plan.id);
    return error;
  }
  const { error } = await supabase.from("daily_plans").insert({
    user_id: userId,
    date,
    main_study: mainStudy,
    extra_task: "",
    notes: "",
    job_target: 10,
    is_exam_day: false,
  });
  return error;
}

async function syncDayDone(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, date: string) {
  const { data: siblings } = await supabase
    .from("study_units")
    .select("status")
    .eq("user_id", userId)
    .eq("scheduled_date", date);
  const list = siblings ?? [];
  if (list.length === 0) return;
  const allDone = list.every((item) => item.status === "done");
  await supabase.from("daily_plans").update({ main_done: allDone }).eq("user_id", userId).eq("date", date);
}

function unitNameError(error: { code?: string; message: string }) {
  return error.code === "23505" ? "You already have a task with that name." : error.message;
}

function borderHex(color: string) {
  const value = color.trim().toLowerCase();
  if (!value) return "";
  return /^#[0-9a-f]{6}$/.test(value) ? value : null;
}

export async function saveBorderColor(date: string, color: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pick a day first." };
  const border = borderHex(color);
  if (border === null) return { error: "Pick a color." };

  const { data: plan } = await supabase.from("daily_plans").select("id").eq("user_id", user.id).eq("date", date).maybeSingle();
  if (plan) {
    const { error } = await supabase.from("daily_plans").update({ border_color: border }).eq("id", plan.id);
    if (error) return { error: error.message };
  } else {
    const { error } = await supabase.from("daily_plans").insert({
      user_id: user.id,
      date,
      main_study: "",
      extra_task: "",
      notes: "",
      job_target: 10,
      is_exam_day: false,
      border_color: border,
    });
    if (error) return { error: error.message };
  }
  refresh();
  return { ok: true as const };
}

export async function saveBoxLabel(date: string, mainStudy: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pick a day first." };
  const label = mainStudy.trim();
  if (label.length > 160) return { error: "Keep the box under 160 characters." };
  const error = await writeFocus(supabase, user.id, date, label);
  if (error) return { error: error.message };
  refresh();
  return { ok: true as const };
}

export async function saveUnit(input: { id?: string; code: string; title: string; date?: string | null }) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const code = input.code.trim();
  const title = input.title.trim();
  if (!code) return { error: "Give it a name." };
  if (code.length > 80) return { error: "Keep the name under 80 characters." };
  if (title.length > 120) return { error: "Keep the subject under 120 characters." };

  if (input.id) {
    const { data: unit } = await supabase.from("study_units").select("*").eq("id", input.id).eq("user_id", user.id).maybeSingle();
    if (!unit) return { error: "Unit not found." };
    const { error } = await supabase.from("study_units").update({ code, title }).eq("id", input.id).eq("user_id", user.id);
    if (error) return { error: unitNameError(error) };
    if (code !== unit.code && unit.scheduled_date) {
      const { data: plan } = await supabase
        .from("daily_plans")
        .select("main_study")
        .eq("user_id", user.id)
        .eq("date", unit.scheduled_date)
        .maybeSingle();
      if (plan) {
        const next = renameCode(plan.main_study ?? "", unit.code, code);
        if (next !== (plan.main_study ?? "").trim()) {
          const writeError = await writeFocus(supabase, user.id, unit.scheduled_date, next);
          if (writeError) return { error: writeError.message };
        }
      }
    }
    refresh();
    return { ok: true as const };
  }

  const date = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : null;
  const { data: existing } = await supabase
    .from("study_units")
    .select("sort_order")
    .eq("user_id", user.id)
    .order("sort_order", { ascending: false })
    .limit(1);
  const { error } = await supabase.from("study_units").insert({
    user_id: user.id,
    code,
    title,
    status: date ? "scheduled" : "leftover",
    scheduled_date: date,
    sort_order: (existing?.[0]?.sort_order ?? 0) + 10,
  });
  if (error) return { error: unitNameError(error) };

  if (date) {
    const { data: plan } = await supabase
      .from("daily_plans")
      .select("main_study")
      .eq("user_id", user.id)
      .eq("date", date)
      .maybeSingle();
    const writeError = await writeFocus(supabase, user.id, date, withCode(plan?.main_study ?? "", code));
    if (writeError) return { error: writeError.message };
  }

  refresh();
  return { ok: true as const };
}

export async function deleteUnit(id: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const { data: unit } = await supabase.from("study_units").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!unit) return { error: "Unit not found." };

  const { error } = await supabase.from("study_units").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { error: error.message };

  if (unit.scheduled_date) {
    const { data: plan } = await supabase
      .from("daily_plans")
      .select("main_study")
      .eq("user_id", user.id)
      .eq("date", unit.scheduled_date)
      .maybeSingle();
    if (plan) {
      const next = withoutCode(plan.main_study ?? "", unit.code);
      if (next !== (plan.main_study ?? "").trim()) {
        const writeError = await writeFocus(supabase, user.id, unit.scheduled_date, next);
        if (writeError) return { error: writeError.message };
      }
    }
    await syncDayDone(supabase, user.id, unit.scheduled_date);
  }

  refresh();
  return { ok: true as const };
}

export async function unscheduleUnit(id: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  const { data: unit } = await supabase.from("study_units").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!unit) return { error: "Unit not found." };
  if (unit.status === "done") return { error: "That unit is already marked done." };

  const previous = unit.scheduled_date as string | null;
  const { error } = await supabase
    .from("study_units")
    .update({ status: "leftover", scheduled_date: null })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { error: error.message };

  if (previous) {
    const { data: plan } = await supabase
      .from("daily_plans")
      .select("main_study")
      .eq("user_id", user.id)
      .eq("date", previous)
      .maybeSingle();
    if (plan) {
      const next = withoutCode(plan.main_study ?? "", unit.code);
      if (next !== (plan.main_study ?? "").trim()) {
        const writeError = await writeFocus(supabase, user.id, previous, next);
        if (writeError) return { error: writeError.message };
      }
    }
    await syncDayDone(supabase, user.id, previous);
  }

  refresh();
  return { ok: true as const };
}

export async function assignUnit(unitId: string, date: string) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pick a day first." };

  const { data: unit } = await supabase.from("study_units").select("*").eq("id", unitId).eq("user_id", user.id).maybeSingle();
  if (!unit) return { error: "Unit not found." };
  if (unit.status === "done") return { error: "That unit is already marked done." };

  const { data: plan } = await supabase
    .from("daily_plans")
    .select("main_study")
    .eq("user_id", user.id)
    .eq("date", date)
    .maybeSingle();

  if (unit.scheduled_date && unit.scheduled_date !== date) {
    const { data: previous } = await supabase
      .from("daily_plans")
      .select("main_study")
      .eq("user_id", user.id)
      .eq("date", unit.scheduled_date)
      .maybeSingle();
    if (previous) {
      const next = withoutCode(previous.main_study ?? "", unit.code);
      if (next !== (previous.main_study ?? "").trim()) {
        const writeError = await writeFocus(supabase, user.id, unit.scheduled_date, next);
        if (writeError) return { error: writeError.message };
      }
    }
  }

  const { error: unitError } = await supabase
    .from("study_units")
    .update({ status: "scheduled", scheduled_date: date })
    .eq("id", unitId)
    .eq("user_id", user.id);
  if (unitError) return { error: unitError.message };

  const writeError = await writeFocus(supabase, user.id, date, withCode(plan?.main_study ?? "", unit.code));
  if (writeError) return { error: writeError.message };

  refresh();
  return { ok: true as const };
}

export async function setUnitDone(unitId: string, done: boolean) {
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };

  const { data: unit } = await supabase.from("study_units").select("*").eq("id", unitId).maybeSingle();
  if (!unit) return { error: "Unit not found." };

  const status = done ? "done" : unit.scheduled_date ? "scheduled" : "leftover";
  const { error } = await supabase.from("study_units").update({ status }).eq("id", unitId).eq("user_id", user.id);
  if (error) return { error: error.message };

  if (unit.scheduled_date) await syncDayDone(supabase, user.id, unit.scheduled_date);

  refresh();
  return { ok: true as const };
}

export async function blankNewAccount() {
  const jar = await cookies();
  if (jar.get("streaks-blank")?.value !== "1") return { ok: true as const };
  const { supabase, user } = await context();
  if (!user) return { error: "Not signed in." };
  await blankFreshAccount(supabase, user.id);
  jar.set("streaks-blank", "", { path: "/", maxAge: 0 });
  refresh();
  return { ok: true as const };
}

export async function signOut() {
  const { supabase } = await context();
  await supabase.auth.signOut();
  redirect("/login");
}
