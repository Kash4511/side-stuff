"use client";

import { useEffect, useState, useTransition } from "react";
import { archiveHabit, linkDemoFriends, reorderHabits, saveHabit, signOut, updateProfile } from "@/lib/actions";
import { autoKind, playAlarm, readAlarmModes, scheduleAlarms, stopAlarmSound, unlockAlarmSound, writeAlarmMode, type AlarmMode } from "@/lib/alarms";
import { todayISO } from "@/lib/dates";
import { minutesToLabel } from "@/lib/format";
import type { AsrMethod, Habit, HabitType, PrayerTimings, Profile, Visibility } from "@/lib/types";
import { CATEGORIES } from "@/lib/types";

export function SettingsView({ profile, habits }: { profile: Profile; habits: Habit[] }) {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="serif text-4xl">Settings</h1>
        <p className="mt-1 text-sm text-muted">City, privacy, habits, and the streak rule.</p>
      </header>
      <ProfileForm profile={profile} />
      <AlarmModes profile={profile} habits={habits} />
      <HabitEditor
        key={habits.map((habit) => `${habit.id}:${habit.sort_order}:${habit.name}:${habit.visible_to_friends}`).join("|")}
        habits={habits}
      />
      <section className="card space-y-3 p-4">
        <h2 className="text-lg">Data</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          <a href="/api/export" className="inline-flex h-12 items-center justify-center rounded-full border border-line px-4 text-sm font-medium">
            Export CSV
          </a>
          <DemoButton />
          <form action={signOut}>
            <button className="h-12 w-full rounded-full border border-line px-4 text-sm font-medium text-amber">Sign out</button>
          </form>
        </div>
      </section>
    </div>
  );
}

function ProfileForm({ profile }: { profile: Profile }) {
  const [form, setForm] = useState({
    username: profile.username,
    display_name: profile.display_name ?? "",
    avatar_url: profile.avatar_url ?? "",
    city: profile.city,
    country: profile.country,
    asr_method: profile.asr_method,
    visibility: profile.visibility,
    streak_threshold: profile.streak_threshold,
    timezone: profile.timezone,
    exam_date: profile.exam_date ?? "",
    reminder_enabled: profile.reminder_enabled,
    reminder_minutes: profile.reminder_minutes,
  });
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  return (
    <form
      className="card space-y-4 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage("");
        startTransition(async () => {
          const result = await updateProfile(form);
          setMessage(result.error ?? "Saved.");
        });
      }}
    >
      <h2 className="text-lg">Profile</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Text label="Display name" value={form.display_name} onChange={(value) => set("display_name", value)} />
        <Text label="Username" value={form.username} onChange={(value) => set("username", value)} />
        <Text label="Avatar URL" value={form.avatar_url} onChange={(value) => set("avatar_url", value)} />
        <Text label="City" value={form.city} onChange={(value) => set("city", value)} />
        <Text label="Country" value={form.country} onChange={(value) => set("country", value)} />
        <Text label="Timezone" value={form.timezone} onChange={(value) => set("timezone", value)} />
        <label className="text-sm">
          <span className="mb-1 block text-muted">Asr calculation</span>
          <select
            value={form.asr_method}
            onChange={(event) => set("asr_method", event.target.value as AsrMethod)}
            className="h-12 w-full rounded-2xl border border-line bg-paper px-3"
          >
            <option value="hanafi">Hanafi</option>
            <option value="standard">Standard (Shafi&apos;i)</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted">Profile</span>
          <select
            value={form.visibility}
            onChange={(event) => set("visibility", event.target.value as Visibility)}
            className="h-12 w-full rounded-2xl border border-line bg-paper px-3"
          >
            <option value="friends">Friends only</option>
            <option value="private">Private</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted">Finals date</span>
          <input
            type="date"
            value={form.exam_date}
            onChange={(event) => set("exam_date", event.target.value)}
            className="h-12 w-full rounded-2xl border border-line bg-paper px-3"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 flex justify-between text-muted">
            Streak threshold <span>{form.streak_threshold}%</span>
          </span>
          <input
            type="range"
            min={40}
            max={100}
            value={form.streak_threshold}
            onChange={(event) => set("streak_threshold", Number(event.target.value))}
            className="w-full accent-moss"
          />
        </label>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5 accent-moss"
          checked={form.reminder_enabled}
          onChange={async (event) => {
            const enabled = event.target.checked;
            let note = enabled ? "Alarms are on." : "Alarms are off.";
            if (enabled && "Notification" in window && Notification.permission !== "granted") {
              const permission = await Notification.requestPermission();
              if (permission !== "granted") {
                note = "Alarms are on. Notifications are blocked, so they only ring while this tab is open.";
              }
            }
            const next = { ...form, reminder_enabled: enabled };
            set("reminder_enabled", enabled);
            setMessage("");
            startTransition(async () => {
              const result = await updateProfile(next);
              setMessage(result.error ?? note);
            });
          }}
        />
        Alarm for salah and study, including while another app is in front
      </label>
      <p className="text-sm text-muted">
        Salah plays the opening of a recorded adhan. Study plays a marimba ringtone. Keep this tab open. Allow notifications if you want the alarm to appear over another app.
      </p>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Snooze for (minutes)</span>
        <input
          type="number"
          min={1}
          max={120}
          value={form.reminder_minutes}
          onChange={(event) => set("reminder_minutes", Number(event.target.value))}
          className="h-12 w-28 rounded-2xl border border-line bg-paper px-3"
        />
      </label>
      <button disabled={pending} className="h-12 w-full rounded-full bg-fill px-6 font-medium text-white disabled:opacity-60 sm:w-auto">
        {pending ? "Saving…" : "Save profile"}
      </button>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
    </form>
  );
}

function NextAlarm({ profile, habits }: { profile: Profile; habits: Habit[] }) {
  const [line, setLine] = useState("Checking the next salah and study time…");

  useEffect(() => {
    let cancelled = false;
    const today = todayISO(profile.timezone);
    const school = profile.asr_method === "standard" ? "0" : "1";
    const url = `/api/prayer-times?city=${encodeURIComponent(profile.city)}&country=${encodeURIComponent(profile.country)}&school=${school}&date=${today}`;
    (async () => {
      let prayer: PrayerTimings | null = null;
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
        if (response.ok) {
          const body = (await response.json()) as { timings?: PrayerTimings };
          prayer = body.timings ?? null;
        }
      } catch {
        prayer = null;
      }
      if (cancelled) return;
      const alarms = scheduleAlarms({
        habits,
        modes: readAlarmModes(profile.id),
        date: today,
        exam: false,
        prayer,
        timeZone: profile.timezone,
      });
      const upcoming = alarms.filter((alarm) => alarm.at > Date.now());
      const next = upcoming[0];
      if (!profile.reminder_enabled) {
        setLine(next ? `Alarm switch is off. Next would be ${next.name} at ${minutesToLabel(next.minutes)}.` : "Alarm switch is off.");
        return;
      }
      if (!next) {
        setLine(alarms.length ? "Today's salah and study alarms have already passed." : "No salah or study time is set for today.");
        return;
      }
      const later = upcoming.length - 1;
      setLine(`Next: ${next.kind === "salah" ? "Salah" : "Study"} · ${next.name} at ${minutesToLabel(next.minutes)}${later ? ` · ${later} more today` : ""}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [profile, habits]);

  return <p className="text-sm text-muted">{line}</p>;
}

function AlarmModes({ profile, habits }: { profile: Profile; habits: Habit[] }) {
  const [modes, setModes] = useState<Record<string, AlarmMode>>({});
  useEffect(() => {
    setModes(readAlarmModes(profile.id));
  }, [profile.id]);

  const timed = habits.filter((habit) => habit.planned_time || habit.friday_time || habit.prayer_key);

  return (
    <section className="card space-y-3 p-4">
      <h2 className="text-lg">Salah or study</h2>
      <NextAlarm profile={profile} habits={habits} />
      <p className="text-sm text-muted">
        Auto detects prayer and study. Pick Salah or Study yourself when you want a different alarm.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            unlockAlarmSound();
            playAlarm("salah");
          }}
          className="h-12 rounded-full border border-line px-4 text-sm font-medium"
        >
          Play salah
        </button>
        <button
          type="button"
          onClick={() => {
            unlockAlarmSound();
            playAlarm("study");
          }}
          className="h-12 rounded-full border border-line px-4 text-sm font-medium"
        >
          Play study
        </button>
        <button type="button" onClick={stopAlarmSound} className="h-12 rounded-full border border-line px-4 text-sm font-medium">
          Stop
        </button>
      </div>
      <ul className="space-y-2">
        {timed.map((habit) => {
          const detected = autoKind(habit);
          const mode = modes[habit.id] ?? "auto";
          return (
            <li key={habit.id} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-center">
              <p className="truncate text-sm">{habit.name}</p>
              <select
                value={mode}
                aria-label={`Alarm for ${habit.name}`}
                onChange={(event) => {
                  const next = event.target.value as AlarmMode;
                  writeAlarmMode(profile.id, habit.id, next);
                  setModes(readAlarmModes(profile.id));
                }}
                className="h-12 rounded-2xl border border-line bg-paper px-3 text-sm"
              >
                <option value="auto">Auto · {detected === "salah" ? "Salah" : detected === "study" ? "Study" : "Off"}</option>
                <option value="salah">Salah</option>
                <option value="study">Study</option>
                <option value="off">Off</option>
              </select>
            </li>
          );
        })}
        {timed.length === 0 ? <li className="text-sm text-muted">Add a habit with a time and it can alarm.</li> : null}
      </ul>
    </section>
  );
}

function HabitEditor({ habits }: { habits: Habit[] }) {
  const [rows, setRows] = useState(habits);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setRows(next);
    startTransition(async () => {
      const result = await reorderHabits(next.map((habit) => habit.id));
      if (result.error) setMessage(result.error);
    });
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg">Habits</h2>
        <button type="button" className="text-sm text-moss-strong" onClick={() => setAdding((value) => !value)}>
          {adding ? "Close" : "Add habit"}
        </button>
      </div>
      <p className="text-sm text-muted">
        Private habits still count for you. Friends only see the ones you leave visible, plus your overall percent.
      </p>
      {adding ? (
        <HabitForm
          onDone={(error) => {
            setMessage(error ?? "Habit added. Refresh if the list looks stale.");
            setAdding(false);
          }}
        />
      ) : null}
      <ul className="space-y-2">
        {rows.map((habit, index) => (
          <li key={habit.id} className="card p-3">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate">{habit.name}</p>
                <p className="text-xs uppercase tracking-wide text-muted">
                  {habit.category} · {habit.type}
                  {habit.visible_to_friends ? "" : " · private"}
                </p>
              </div>
              <IconButton label="Move up" onClick={() => move(index, -1)}>↑</IconButton>
              <IconButton label="Move down" onClick={() => move(index, 1)}>↓</IconButton>
              <button type="button" className="h-11 px-2 text-sm" onClick={() => setEditing(editing === habit.id ? null : habit.id)}>
                Edit
              </button>
            </div>
            {editing === habit.id ? (
              <HabitForm
                habit={habit}
                onDone={(error) => {
                  setMessage(error ?? "Saved.");
                  if (!error) setEditing(null);
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
      {pending ? <p className="text-xs text-muted">Updating order…</p> : null}
    </section>
  );
}

function HabitForm({ habit, onDone }: { habit?: Habit; onDone: (error?: string) => void }) {
  const [name, setName] = useState(habit?.name ?? "");
  const [category, setCategory] = useState(habit?.category ?? "Study");
  const [type, setType] = useState<HabitType>(habit?.type ?? "checkbox");
  const [target, setTarget] = useState(habit?.target ?? 10);
  const [time, setTime] = useState(habit?.planned_time?.slice(0, 5) ?? "");
  const [visible, setVisible] = useState(habit?.visible_to_friends ?? true);
  const [skip, setSkip] = useState(habit?.skip_on_exam ?? false);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="mt-3 grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await saveHabit({
            id: habit?.id,
            name,
            category,
            type,
            target: type === "counter" ? target : null,
            planned_time: time || null,
            visible_to_friends: visible,
            skip_on_exam: skip,
          });
          onDone(result.error);
        });
      }}
    >
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" className="h-12 rounded-2xl border border-line bg-paper px-3" />
      <div className="grid grid-cols-2 gap-2">
        <select value={category} onChange={(event) => setCategory(event.target.value)} className="h-12 rounded-2xl border border-line bg-paper px-3">
          {CATEGORIES.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <select value={type} onChange={(event) => setType(event.target.value as HabitType)} className="h-12 rounded-2xl border border-line bg-paper px-3">
          <option value="checkbox">Checkbox</option>
          <option value="counter">Counter</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input type="time" value={time} onChange={(event) => setTime(event.target.value)} className="h-12 rounded-2xl border border-line bg-paper px-3" />
        {type === "counter" ? (
          <input type="number" min={1} value={target ?? 1} onChange={(event) => setTarget(Number(event.target.value))} className="h-12 rounded-2xl border border-line bg-paper px-3" />
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} className="h-5 w-5 accent-moss" />
        Visible to friends
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={skip} onChange={(event) => setSkip(event.target.checked)} className="h-5 w-5 accent-moss" />
        Skip on exam days
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button disabled={pending} className="h-12 rounded-full bg-fill px-4 text-sm font-medium text-white">
          {habit ? "Save habit" : "Add"}
        </button>
        {habit ? (
          <button
            type="button"
            className="h-12 rounded-full border border-line px-4 text-sm font-medium text-amber"
            onClick={() => {
              startTransition(async () => {
                const result = await archiveHabit(habit.id);
                onDone(result.error);
              });
            }}
          >
            Archive
          </button>
        ) : null}
      </div>
    </form>
  );
}

function DemoButton() {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        className="h-12 w-full rounded-full border border-line px-4 text-sm font-medium"
        onClick={() => {
          startTransition(async () => {
            const result = await linkDemoFriends();
            setMessage(result.error ?? "Demo friends added. Open Friends or Ranks.");
          });
        }}
      >
        Add demo friends
      </button>
      {message ? <p className="mt-2 text-sm text-muted">{message}</p> : null}
    </div>
  );
}

function Text({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="text-sm">
      <span className="mb-1 block text-muted">{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} className="h-12 w-full rounded-2xl border border-line bg-paper px-3" />
    </label>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid h-11 w-11 place-items-center rounded-full border border-line">
      {children}
    </button>
  );
}
