export type HabitType = "checkbox" | "counter";
export type AsrMethod = "hanafi" | "standard";
export type Visibility = "friends" | "private";
export type UnitStatus = "leftover" | "scheduled" | "done";
export type TimeFormat = "12" | "24";

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  city: string;
  country: string;
  asr_method: AsrMethod;
  visibility: Visibility;
  streak_threshold: number;
  timezone: string;
  exam_date: string | null;
  reminder_enabled: boolean;
  reminder_minutes: number;
  time_format?: TimeFormat;
  current_streak: number;
  longest_streak: number;
  stats_through: string | null;
  created_at: string;
};

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  category: string;
  type: HabitType;
  target: number | null;
  planned_time: string | null;
  visible_to_friends: boolean;
  sort_order: number;
  archived: boolean;
  starts_on: string;
  archived_on: string | null;
  skip_on_exam: boolean;
  prayer_key: string | null;
  friday_label: string | null;
  friday_time: string | null;
  weekdays?: number;
};

export type HabitLog = {
  id: string;
  habit_id: string;
  user_id: string;
  date: string;
  value: number;
  skipped: boolean;
};

export type DailyPlan = {
  id: string;
  user_id: string;
  date: string;
  main_study: string;
  extra_task: string;
  notes: string;
  job_target: number;
  is_exam_day: boolean;
  main_done: boolean;
  extra_done: boolean;
  border_color?: string;
};

export type StudyUnit = {
  id: string;
  user_id: string;
  code: string;
  title: string;
  status: UnitStatus;
  scheduled_date: string | null;
  sort_order: number;
};

export type PointsDay = {
  user_id: string;
  date: string;
  points: number;
  completion_percent: number;
  streak_after: number;
  used_freeze: boolean;
};

export type FriendCard = {
  friend_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  visibility: Visibility;
  friendship_status: "pending" | "accepted";
  direction: "incoming" | "outgoing";
  today_percent: number | null;
  today_points: number | null;
  current_streak: number | null;
  longest_streak: number | null;
};

export type PrayerTimings = {
  Fajr?: string;
  Dhuhr?: string;
  Asr?: string;
  Maghrib?: string;
  Isha?: string;
};

export const CATEGORIES = [
  "Prayer",
  "Fitness",
  "Diet",
  "Study",
  "Jobs",
  "Rest",
  "Sleep",
] as const;

export const MILESTONES = [7, 30, 100] as const;
