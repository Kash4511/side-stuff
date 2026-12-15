"use client";

import { useEffect, useState, useTransition } from "react";
import { removeDayBlock, saveDayBlock } from "@/lib/actions";
import { isFriday } from "@/lib/dates";
import type { Habit } from "@/lib/types";
import {
  DAY_LABELS,
  REPEAT_OPTIONS,
  bitForDate,
  daysFromMask,
  defaultMask,
  readLocalWeekdays,
  repeatLabel,
  scheduledOn,
  weekdaysOf,
  writeLocalWeekday,
} from "@/lib/weekdays";

function clockValue(value: string | null) {
  if (!value) return "";
  const match = value.match(/(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : "";
}

function shownTime(habit: Habit, date: string) {
  if (isFriday(date) && habit.friday_time) return habit.friday_time;
  return habit.planned_time;
}

type Row = {
  id: string;
  name: string;
  time: string;
  weekdays: number;
  oneDay: boolean;
};

export function DayTimetable({ day, habits, userId }: { day: string; habits: Habit[]; userId: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [draftName, setDraftName] = useState("");
  const [draftTime, setDraftTime] = useState("18:00");
  const [draftDays, setDraftDays] = useState(127);
  const [draftOnce, setDraftOnce] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const masks = readLocalWeekdays(userId);
    setRows(
      habits
        .filter((habit) => scheduledOn(habit, day, masks))
        .sort((a, b) => (shownTime(a, day) ?? "99:99").localeCompare(shownTime(b, day) ?? "99:99"))
        .map((habit) => {
          const oneDay = Boolean(habit.archived_on && habit.starts_on === habit.archived_on);
          return {
            id: habit.id,
            name: habit.name,
            time: clockValue(shownTime(habit, day)),
            weekdays: oneDay ? bitForDate(day) : weekdaysOf(habit, masks),
            oneDay,
          };
        }),
    );
  }, [day, habits, userId]);

  function note(result: { error?: string; id?: string; weekdaysSaved?: boolean }, mask: number, saved: string) {
    if (result.error) {
      setMessage(result.error);
      return;
    }
    if (result.id && result.weekdaysSaved === false) {
      writeLocalWeekday(userId, result.id, mask);
      setMessage("Saved on this browser. Re-run supabase/schema.sql so the repeat days sync everywhere.");
      return;
    }
    setMessage(saved);
  }

  function saveRow(row: Row) {
    setMessage("");
    startTransition(async () => {
      const result = await saveDayBlock({
        id: row.id,
        date: day,
        name: row.name,
        time: row.time,
        onlyThisDay: row.oneDay,
        weekdays: row.weekdays,
      });
      note(result, row.weekdays, "Saved.");
    });
  }

  return (
    <section className="card space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="serif text-2xl">Timetable</h2>
        <p className="mt-1 text-sm text-muted">Tasks on this day. Choose how often each one repeats, then save.</p>
      </div>
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.id} className="rounded-2xl bg-paper p-3">
            <div className="grid gap-2 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
              <input
                type="time"
                value={row.time}
                aria-label={`Time for ${row.name}`}
                onChange={(event) => patch(setRows, row.id, { time: event.target.value })}
                className="h-11 w-full rounded-xl border border-line bg-card px-3"
              />
              <input
                value={row.name}
                aria-label="Task name"
                onChange={(event) => patch(setRows, row.id, { name: event.target.value })}
                className="h-11 w-full rounded-xl border border-line bg-card px-3"
              />
            </div>
            <RepeatEditor
              weekdays={row.weekdays}
              oneDay={row.oneDay}
              anchor={day}
              onWeekdays={(weekdays) => patch(setRows, row.id, { weekdays, oneDay: false })}
              onOnce={(oneDay) => patch(setRows, row.id, { oneDay, weekdays: oneDay ? bitForDate(day) : row.weekdays || 127 })}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={pending} onClick={() => saveRow(row)} className="h-11 rounded-full bg-fill px-4 text-sm font-medium text-white disabled:opacity-60">
                Save
              </button>
              <button
                type="button"
                disabled={pending}
                className="h-11 rounded-full border border-line px-4 text-sm font-medium"
                onClick={() => {
                  startTransition(async () => {
                    const result = await removeDayBlock(row.id, day);
                    setMessage(result.error ?? "Deleted.");
                  });
                }}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
        {rows.length === 0 ? <li className="text-sm text-muted">Nothing on this day.</li> : null}
      </ul>

      <form
        className="space-y-3 border-t border-line pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          setMessage("");
          startTransition(async () => {
            const result = await saveDayBlock({
              date: day,
              name: draftName,
              time: draftTime,
              onlyThisDay: draftOnce,
              weekdays: draftDays,
            });
            if (!result.error) {
              setDraftName("");
              setDraftOnce(false);
              setDraftDays(127);
            }
            note(result, draftDays, draftOnce ? "Added for this day." : `Added · ${repeatLabel(draftDays).toLowerCase()}.`);
          });
        }}
      >
        <p className="text-sm font-medium">Add a task</p>
        <div className="grid gap-2 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
          <input type="time" value={draftTime} aria-label="New task time" onChange={(event) => setDraftTime(event.target.value)} className="h-11 w-full rounded-xl border border-line bg-paper px-3" />
          <input
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
            placeholder="Task name"
            className="h-11 w-full rounded-xl border border-line bg-paper px-3"
          />
        </div>
        <RepeatEditor
          weekdays={draftDays}
          oneDay={draftOnce}
          anchor={day}
          onWeekdays={(weekdays) => {
            setDraftOnce(false);
            setDraftDays(weekdays);
          }}
          onOnce={setDraftOnce}
        />
        <button disabled={pending} className="h-11 w-full rounded-full bg-fill text-sm font-medium text-white disabled:opacity-60 sm:w-auto sm:px-5">
          {pending ? "Saving…" : "Add task"}
        </button>
      </form>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
    </section>
  );
}

function patch(setRows: (value: Row[] | ((current: Row[]) => Row[])) => void, id: string, next: Partial<Row>) {
  setRows((current) => current.map((row) => (row.id === id ? { ...row, ...next } : row)));
}

function RepeatEditor({
  weekdays,
  oneDay,
  anchor,
  onWeekdays,
  onOnce,
}: {
  weekdays: number;
  oneDay: boolean;
  anchor: string;
  onWeekdays: (mask: number) => void;
  onOnce: (oneDay: boolean) => void;
}) {
  const count = oneDay ? 0 : daysFromMask(weekdays).length || 7;
  return (
    <div className="mt-3 space-y-2">
      <label className="block text-sm">
        <span className="mb-1 block text-xs text-muted">Repeats</span>
        <select
          value={oneDay ? "once" : String(count)}
          aria-label="How often this task repeats"
          onChange={(event) => {
            if (event.target.value === "once") {
              onOnce(true);
              return;
            }
            onOnce(false);
            onWeekdays(defaultMask(Number(event.target.value), anchor));
          }}
          className="h-11 w-full rounded-xl border border-line bg-card px-3"
        >
          <option value="once">This day only</option>
          {REPEAT_OPTIONS.map((option) => (
            <option key={option.days} value={option.days}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {oneDay ? (
        <p className="text-xs text-muted">Shows on this date and does not come back next week.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
          {DAY_LABELS.map((label, index) => {
            const on = (weekdays & (1 << index)) !== 0;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const next = weekdays ^ (1 << index);
                  if (daysFromMask(next).length === 0) return;
                  onWeekdays(next);
                }}
                className={`h-10 min-w-11 rounded-full px-2 text-xs font-medium ${on ? "bg-fill text-white" : "border border-line text-muted"}`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
