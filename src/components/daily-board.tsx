"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { FocusCard } from "@/components/focus-card";
import { HabitRow } from "@/components/habit-row";
import { ProgressRing } from "@/components/progress-ring";
import { saveLog } from "@/lib/actions";
import { finalsLabel, formatPretty, isFriday, nowMinutes, todayISO } from "@/lib/dates";
import { timeToMinutes } from "@/lib/format";
import {
  displayName,
  displayTime,
  effectiveTarget,
  isExcluded,
  scoreCounted,
  toScoreInput,
} from "@/lib/scoring";
import type { DailyPlan, Habit, HabitLog, PointsDay, PrayerTimings, Profile, StudyUnit } from "@/lib/types";
import { MILESTONES } from "@/lib/types";
import { readLocalWeekdays, scheduledOn } from "@/lib/weekdays";

export function DailyBoard({
  profile,
  date,
  today,
  days,
  habits,
  logs,
  plan,
  points,
  units,
}: {
  profile: Profile;
  date: string;
  today: string;
  days: string[];
  habits: Habit[];
  logs: HabitLog[];
  plan: DailyPlan | null;
  points: PointsDay | null;
  units: StudyUnit[];
}) {
  const [prayer, setPrayer] = useState<PrayerTimings | null>(null);
  const [prayerNote, setPrayerNote] = useState("");
  const [clock, setClock] = useState<number | null>(null);
  const [localLogs, setLocalLogs] = useState(logs);
  const [score, setScore] = useState({
    percent: points?.completion_percent ?? 0,
    points: points?.points ?? 0,
  });
  const [streak, setStreak] = useState(profile.current_streak);
  const [popId, setPopId] = useState<string | null>(null);
  const [milestone, setMilestone] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [localDays, setLocalDays] = useState<Record<string, number>>({});
  const [, startTransition] = useTransition();

  useEffect(() => {
    setLocalDays(readLocalWeekdays(profile.id));
  }, [profile.id]);

  useEffect(() => {
    const school = profile.asr_method === "standard" ? "0" : "1";
    const key = `prayer:${date}:${profile.city}:${profile.country}:${school}`;
    let cancelled = false;
    const cached = sessionStorage.getItem(key);
    if (cached) {
      // Read after paint so this effect does not set state in the same turn.
      const timer = window.setTimeout(() => {
        if (cancelled) return;
        setPrayer(JSON.parse(cached) as PrayerTimings);
        setPrayerNote("");
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    const url = `/api/prayer-times?city=${encodeURIComponent(profile.city)}&country=${encodeURIComponent(profile.country)}&school=${school}&date=${date}`;
    fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error("fallback");
        return response.json() as Promise<{ timings?: PrayerTimings }>;
      })
      .then((body) => {
        if (cancelled || !body.timings) return;
        sessionStorage.setItem(key, JSON.stringify(body.timings));
        setPrayer(body.timings);
        setPrayerNote("");
      })
      .catch(() => {
        if (!cancelled) setPrayerNote("Showing saved times. Check the city in Settings if this persists.");
      });
    return () => {
      cancelled = true;
    };
  }, [date, profile.asr_method, profile.city, profile.country]);

  useEffect(() => {
    if (date !== today) return;
    const first = window.setTimeout(() => setClock(nowMinutes(profile.timezone)), 0);
    const id = window.setInterval(() => setClock(nowMinutes(profile.timezone)), 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [date, today, profile.timezone]);

  const exam = Boolean(plan?.is_exam_day);
  const jobTarget = plan?.job_target ?? 10;
  const logByHabit = useMemo(() => new Map(localLogs.map((log) => [log.habit_id, log])), [localLogs]);

  const dayHabits = useMemo(
    () => habits.filter((habit) => scheduledOn(habit, date, localDays)),
    [habits, date, localDays],
  );

  const items = useMemo(() => {
    return dayHabits
      .map((habit) => {
        const log = logByHabit.get(habit.id);
        const time = displayTime(habit, date, prayer);
        return {
          habit,
          log,
          name: displayName(habit, date),
          time,
          minutes: time ? timeToMinutes(time) : 24 * 60 + habit.sort_order,
          excluded: isExcluded(toScoreInput(habit, log), exam),
          target: effectiveTarget(habit, jobTarget),
        };
      })
      .sort((a, b) => a.minutes - b.minutes || a.habit.sort_order - b.habit.sort_order);
  }, [dayHabits, logByHabit, date, prayer, exam, jobTarget]);

  const viewingToday = date === todayISO(profile.timezone) || date === today;
  const upNextId = viewingToday && clock !== null
    ? items.find((item) => !item.excluded && item.minutes >= clock && !isDone(item))?.habit.id
    : undefined;

  const live = scoreCounted(
    dayHabits.map((habit) => toScoreInput(habit, logByHabit.get(habit.id))),
    exam,
    jobTarget,
  );

  function commit(habitId: string, value: number, skipped: boolean) {
    const previous = localLogs;
    const nextLog: HabitLog = {
      id: logByHabit.get(habitId)?.id ?? "optimistic",
      habit_id: habitId,
      user_id: profile.id,
      date,
      value,
      skipped,
    };
    setLocalLogs((current) => [...current.filter((log) => log.habit_id !== habitId), nextLog]);
    setPopId(habitId);
    window.setTimeout(() => setPopId((current) => (current === habitId ? null : current)), 320);
    setError("");

    startTransition(async () => {
      const result = await saveLog({ habitId, date, value, skipped });
      if ("error" in result) {
        if (result.error) {
          setLocalLogs(previous);
          setError(result.error);
        }
        return;
      }
      const previousStreak = streak;
      setScore({ percent: result.percent, points: result.points });
      setStreak(result.streak);
      const hit = MILESTONES.find((mark) => result.streak === mark && previousStreak < mark);
      if (hit && !seenMilestone(hit)) setMilestone(hit);
    });
  }

  const nowIndex =
    viewingToday && clock !== null ? items.findIndex((item) => item.minutes >= clock) : -1;

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          {profile.exam_date ? <p className="text-sm text-moss">{finalsLabel(today, profile.exam_date)}</p> : null}
          <h1 className="serif mt-1 text-4xl tracking-tight">{viewingToday ? "Today" : formatPretty(date)}</h1>
          {isFriday(date) && habits.some((habit) => habit.friday_time || habit.friday_label) ? (
            <p className="mt-1 text-sm text-muted">Jumu&apos;ah. Zuhr, lunch, and nap are shifted.</p>
          ) : null}
        </div>
        <div className="text-right">
          <p className="text-sm text-muted">{streak > 0 ? `${streak} day streak` : "No streak yet"}</p>
          <p className="text-xs text-muted">{score.points} pts</p>
        </div>
      </div>

      <FocusCard date={date} plan={plan} units={units} />

      <section className="card flex items-center gap-4 p-4">
        <ProgressRing percent={live.countable > 0 ? live.percent : score.percent} />
        <div>
          <p className="text-sm text-muted">
            {live.countable === 0 ? "Nothing counted" : `${live.countable} habits in today`}
          </p>
          <p className="mt-1 text-sm text-ink">
            {profile.streak_threshold}% keeps the streak. One miss each week can freeze it.
          </p>
          {prayerNote ? <p className="mt-2 text-xs text-amber">{prayerNote}</p> : null}
        </div>
      </section>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map((day) => {
          const selected = day === date;
          return (
            <Link
              key={day}
              href={day === today ? "/" : `/?d=${day}`}
              className={`min-h-14 min-w-[4.25rem] rounded-2xl border px-3 py-2 text-center text-sm ${
                selected ? "border-moss bg-fill text-white" : "border-line bg-card text-ink"
              }`}
            >
              <span className="block text-[10px] uppercase tracking-wide opacity-80">{formatPretty(day).split(",")[0]}</span>
              <span className="tabular-nums">{Number(day.slice(8))}</span>
            </Link>
          );
        })}
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted">
          Nothing on this day yet.{" "}
          <Link href="/settings" className="text-moss-strong">
            Add a habit in Settings
          </Link>
          .
        </p>
      ) : null}
      <ol className="space-y-2">
        {items.map((item, index) => {
          const showNow = index === nowIndex;
          const overdue = Boolean(
            viewingToday && clock !== null && item.minutes < clock && !item.excluded && !isDone(item),
          );
          return (
            <div key={item.habit.id}>
              {showNow && clock !== null ? <NowMarker minutes={clock} /> : null}
              <HabitRow
                name={item.name}
                category={item.habit.category}
                time={item.time}
                type={item.habit.type}
                value={item.log?.value ?? 0}
                target={item.target}
                excluded={item.excluded}
                overdue={overdue}
                upNext={item.habit.id === upNextId}
                popping={popId === item.habit.id}
                onToggle={() => {
                  if (item.excluded) {
                    commit(item.habit.id, 1, false);
                    return;
                  }
                  const done = (item.log?.value ?? 0) >= 1 && !item.log?.skipped;
                  if (done && item.habit.skip_on_exam && exam) {
                    commit(item.habit.id, 0, true);
                    return;
                  }
                  commit(item.habit.id, done ? 0 : 1, false);
                }}
                onChange={(value) => commit(item.habit.id, value, false)}
              />
            </div>
          );
        })}
        {viewingToday && clock !== null && nowIndex === -1 ? <NowMarker minutes={clock} /> : null}
      </ol>
      {error ? <p className="text-sm text-amber">{error}</p> : null}
      {milestone ? <Milestone days={milestone} onClose={() => setMilestone(null)} /> : null}
    </div>
  );
}

function isDone(item: { excluded: boolean; habit: Habit; log?: HabitLog; target: number }) {
  if (item.excluded) return false;
  const value = item.log?.value ?? 0;
  return item.habit.type === "counter" ? value >= item.target : value >= 1;
}

function NowMarker({ minutes }: { minutes: number }) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const label = `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "pm" : "am"}`;
  return (
    <div className="flex items-center gap-3 py-1 text-xs font-medium uppercase tracking-[0.16em] text-moss">
      <span className="h-px flex-1 bg-moss/40" />
      Now · {label}
      <span className="h-px flex-1 bg-moss/40" />
    </div>
  );
}

function Milestone({ days, onClose }: { days: number; onClose: () => void }) {
  const line = days === 7 ? "One week, kept." : days === 30 ? "Thirty days in a row." : "One hundred days.";
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink/40 px-6" role="dialog" aria-modal>
      <div className="card rise max-w-sm p-6 text-center">
        <p className="text-sm uppercase tracking-[0.18em] text-moss">{days} days</p>
        <h2 className="serif mt-2 text-4xl">{line}</h2>
        <button type="button" onClick={onClose} className="mt-6 h-12 rounded-full bg-fill px-6 text-white">
          Keep going
        </button>
      </div>
    </div>
  );
}

function seenMilestone(days: number) {
  const key = "streaks-celebrated";
  const seen = new Set<number>(JSON.parse(localStorage.getItem(key) || "[]"));
  if (seen.has(days)) return true;
  seen.add(days);
  localStorage.setItem(key, JSON.stringify([...seen]));
  return false;
}
