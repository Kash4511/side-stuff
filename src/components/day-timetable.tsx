"use client";

import { useState, useTransition } from "react";
import { removeDayBlock, saveDayBlock } from "@/lib/actions";
import { isFriday } from "@/lib/dates";
import type { Habit } from "@/lib/types";

function onDay(habit: Habit, date: string) {
  if (habit.starts_on > date) return false;
  if (habit.archived_on && habit.archived_on < date) return false;
  return true;
}

function clockValue(value: string | null) {
  if (!value) return "";
  const match = value.match(/(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : "";
}

function shownTime(habit: Habit, date: string) {
  if (isFriday(date) && habit.friday_time) return habit.friday_time;
  return habit.planned_time;
}

export function DayTimetable({ day, habits }: { day: string; habits: Habit[] }) {
  const blocks = habits
    .filter((habit) => onDay(habit, day))
    .sort((a, b) => (shownTime(a, day) ?? "99:99").localeCompare(shownTime(b, day) ?? "99:99"));
  const [rows, setRows] = useState(() =>
    blocks.map((habit) => ({
      id: habit.id,
      name: habit.name,
      time: clockValue(shownTime(habit, day)),
      oneDay: Boolean(habit.archived_on && habit.starts_on === habit.archived_on),
      friday: Boolean(isFriday(day) && habit.friday_time),
    })),
  );
  const [draftName, setDraftName] = useState("");
  const [draftTime, setDraftTime] = useState("18:00");
  const [onlyThisDay, setOnlyThisDay] = useState(true);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function saveRow(row: (typeof rows)[number]) {
    setMessage("");
    startTransition(async () => {
      const result = await saveDayBlock({
        id: row.id,
        date: day,
        name: row.name,
        time: row.time,
        onlyThisDay: row.oneDay,
      });
      setMessage(result.error ?? "Time saved.");
    });
  }

  return (
    <section className="card space-y-3 p-4">
      <div>
        <h2 className="serif text-2xl">Timetable</h2>
        <p className="mt-1 text-sm text-muted">
          Change a time to move that block on this day. A Friday time stays on Fridays. A one-day block does not repeat.
        </p>
      </div>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.id} className="rounded-2xl border border-line bg-paper p-3">
            <div className="grid gap-2 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
              <input
                type="time"
                value={row.time}
                aria-label={`Time for ${row.name}`}
                onChange={(event) =>
                  setRows((current) => current.map((item) => (item.id === row.id ? { ...item, time: event.target.value } : item)))
                }
                className="h-12 w-full rounded-xl border border-line bg-card px-3"
              />
              <input
                value={row.name}
                aria-label="Block name"
                onChange={(event) =>
                  setRows((current) => current.map((item) => (item.id === row.id ? { ...item, name: event.target.value } : item)))
                }
                className="h-12 w-full rounded-xl border border-line bg-card px-3"
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-moss-soft px-3 py-1 text-xs text-moss-strong">
                {row.oneDay ? "This day only" : row.friday ? "Fridays" : "Every day"}
              </span>
              <button type="button" disabled={pending} onClick={() => saveRow(row)} className="h-12 flex-1 rounded-full bg-fill px-4 text-sm font-medium text-white disabled:opacity-60 sm:flex-none">
                Save
              </button>
              {row.oneDay ? (
                <button
                  type="button"
                  disabled={pending}
                  className="h-12 flex-1 rounded-full border border-line px-4 text-sm font-medium sm:flex-none"
                  onClick={() => {
                    startTransition(async () => {
                      const result = await removeDayBlock(row.id, day);
                      setMessage(result.error ?? "Removed from this day.");
                    });
                  }}
                >
                  Remove
                </button>
              ) : null}
            </div>
          </li>
        ))}
        {rows.length === 0 ? <li className="text-sm text-muted">Nothing scheduled.</li> : null}
      </ul>
      <form
        className="grid gap-2 border-t border-line pt-3 sm:grid-cols-[8.5rem_minmax(0,1fr)]"
        onSubmit={(event) => {
          event.preventDefault();
          setMessage("");
          startTransition(async () => {
            const result = await saveDayBlock({
              date: day,
              name: draftName,
              time: draftTime,
              onlyThisDay,
            });
            if (result.error) setMessage(result.error);
            else {
              setDraftName("");
              setMessage(onlyThisDay ? "Added for this day." : "Added to the routine.");
            }
          });
        }}
      >
        <p className="text-sm font-medium sm:col-span-2">Add an event</p>
        <input type="time" value={draftTime} aria-label="New block time" onChange={(event) => setDraftTime(event.target.value)} className="h-12 w-full rounded-xl border border-line bg-paper px-3" />
        <input
          value={draftName}
          onChange={(event) => setDraftName(event.target.value)}
          placeholder="Event name"
          className="h-12 w-full rounded-xl border border-line bg-paper px-3"
        />
        <label className="flex h-12 items-center gap-2 rounded-xl border border-line px-3 text-sm sm:col-span-2">
          <input type="checkbox" checked={onlyThisDay} onChange={(event) => setOnlyThisDay(event.target.checked)} className="h-5 w-5 accent-moss" />
          Only this day
        </label>
        <button disabled={pending} className="h-12 rounded-full bg-fill text-sm font-medium text-white disabled:opacity-60 sm:col-span-2">
          {pending ? "Adding…" : "Add to timetable"}
        </button>
      </form>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
    </section>
  );
}
