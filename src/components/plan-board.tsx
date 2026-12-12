"use client";

import { useMemo, useState, useTransition } from "react";
import { DayTimetable } from "@/components/day-timetable";
import { assignUnit, savePlan, setUnitDone } from "@/lib/actions";
import { addMonths, formatLong, formatMonth, monthGrid } from "@/lib/dates";
import type { DailyPlan, Habit, StudyUnit } from "@/lib/types";

export function PlanBoard({
  today,
  selected,
  plans,
  units,
  habits,
}: {
  today: string;
  selected: string;
  plans: DailyPlan[];
  units: StudyUnit[];
  habits: Habit[];
}) {
  const [cursor, setCursor] = useState(`${selected.slice(0, 7)}-01`);
  const [day, setDay] = useState(selected);
  const [placing, setPlacing] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  const planByDate = useMemo(() => new Map(plans.map((plan) => [plan.date, plan])), [plans]);
  const cells = monthGrid(cursor);
  const plan = planByDate.get(day) ?? null;
  const leftovers = units.filter((unit) => unit.status === "leftover");
  const dayUnits = units.filter((unit) => unit.scheduled_date === day);
  const done = units.filter((unit) => unit.status === "done");

  function place(unitId: string, date: string) {
    setMessage("");
    startTransition(async () => {
      const result = await assignUnit(unitId, date);
      setMessage(result.error ?? "Placed on the day.");
      if (!result.error) setPlacing(null);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-4">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="serif text-4xl">Plan</h1>
            <p className="text-sm text-muted">Drag a leftover unit onto a free day, or tap it and then tap the day.</p>
          </div>
        </header>
        <div className="flex items-center justify-between">
          <button type="button" className="h-11 rounded-full border border-line px-4" onClick={() => setCursor(addMonths(cursor, -1))}>
            Prev
          </button>
          <p className="serif text-xl">{formatMonth(cursor)} {cursor.slice(0, 4)}</p>
          <button type="button" className="h-11 rounded-full border border-line px-4" onClick={() => setCursor(addMonths(cursor, 1))}>
            Next
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] uppercase tracking-wide text-muted">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const focus = planByDate.get(cell.iso)?.main_study;
            const selectedDay = cell.iso === day;
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => {
                  setDay(cell.iso);
                  if (placing) place(placing, cell.iso);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData("text/plain");
                  if (id) place(id, cell.iso);
                }}
                className={`min-h-16 rounded-xl border p-1 text-left text-xs ${
                  selectedDay ? "border-moss bg-moss-soft" : "border-line bg-card"
                } ${cell.inMonth ? "" : "opacity-40"} ${cell.iso === today ? "ring-1 ring-moss" : ""}`}
              >
                <span className="tabular-nums">{Number(cell.iso.slice(8))}</span>
                {focus ? <span className="mt-1 line-clamp-2 block text-[10px] leading-tight text-muted">{focus}</span> : null}
              </button>
            );
          })}
        </div>
        <DayTimetable
          key={`${day}:${habits.map((habit) => `${habit.id}:${habit.planned_time}:${habit.friday_time}:${habit.name}:${habit.archived_on}`).join("|")}`}
          day={day}
          habits={habits}
        />
        <DayForm
          key={`${day}:${plan?.main_study ?? ""}:${plan?.extra_task ?? ""}:${plan?.job_target ?? ""}:${plan?.is_exam_day}`}
          day={day}
          plan={plan}
          units={dayUnits}
        />
        {message ? <p className="text-sm text-muted">{message}</p> : null}
        {pending ? <p className="text-xs text-muted">Saving…</p> : null}
      </div>

      <aside className="space-y-4">
        <section className="card p-4">
          <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Leftover units</h2>
          {placing ? <p className="mt-2 text-sm text-moss">Tap a free day to place it.</p> : null}
          <ul className="mt-3 space-y-2">
            {leftovers.map((unit) => (
              <li key={unit.id}>
                <button
                  type="button"
                  draggable
                  onDragStart={(event) => event.dataTransfer.setData("text/plain", unit.id)}
                  onClick={() => setPlacing(unit.id === placing ? null : unit.id)}
                  className={`w-full rounded-2xl border px-3 py-3 text-left text-sm ${
                    placing === unit.id ? "border-moss bg-moss-soft" : "border-line"
                  }`}
                >
                  {unit.code}
                  <span className="block text-xs text-muted">{unit.title}</span>
                </button>
              </li>
            ))}
            {leftovers.length === 0 ? <li className="text-sm text-muted">All placed.</li> : null}
          </ul>
        </section>
        {done.length > 0 ? (
          <section className="card p-4">
            <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Done</h2>
            <ul className="mt-2 space-y-1 text-sm text-muted">
              {done.map((unit) => (
                <li key={unit.id}>{unit.code}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </aside>
    </div>
  );
}

function DayForm({
  day,
  plan,
  units,
}: {
  day: string;
  plan: DailyPlan | null;
  units: StudyUnit[];
}) {
  const [main, setMain] = useState(plan?.main_study ?? "");
  const [extra, setExtra] = useState(plan?.extra_task ?? "");
  const [notes, setNotes] = useState(plan?.notes ?? "");
  const [target, setTarget] = useState(plan?.job_target ?? 10);
  const [exam, setExam] = useState(plan?.is_exam_day ?? false);
  const [mainDone, setMainDone] = useState(plan?.main_done ?? false);
  const [extraDone, setExtraDone] = useState(plan?.extra_done ?? false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="card space-y-3 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage("");
        startTransition(async () => {
          const result = await savePlan({
            date: day,
            main_study: main,
            extra_task: extra,
            notes,
            job_target: target,
            is_exam_day: exam,
            main_done: mainDone,
            extra_done: extraDone,
          });
          setMessage(result.error ?? "Day saved.");
        });
      }}
    >
      <h2 className="serif text-2xl">{formatLong(day)}</h2>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Main study</span>
        <input value={main} onChange={(event) => setMain(event.target.value)} className="h-12 w-full rounded-2xl border border-line bg-paper px-3" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Extra task</span>
        <input value={extra} onChange={(event) => setExtra(event.target.value)} className="h-12 w-full rounded-2xl border border-line bg-paper px-3" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Note</span>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-20 w-full rounded-2xl border border-line bg-paper px-3 py-2" />
      </label>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label>
          Job target
          <input type="number" min={0} value={target} onChange={(event) => setTarget(Number(event.target.value))} className="ml-2 h-11 w-20 rounded-xl border border-line bg-paper px-2" />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={exam} onChange={(event) => setExam(event.target.checked)} className="h-5 w-5 accent-moss" />
          Exam day
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={mainDone} onChange={(event) => setMainDone(event.target.checked)} className="h-5 w-5 accent-moss" />
          Focus done
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={extraDone} onChange={(event) => setExtraDone(event.target.checked)} className="h-5 w-5 accent-moss" />
          Extra done
        </label>
      </div>
      {units.length > 0 ? (
        <ul className="space-y-2 border-t border-line pt-3">
          {units.map((unit) => (
            <li key={unit.id}>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={unit.status === "done"}
                  className="h-5 w-5 accent-moss"
                  onChange={(event) => {
                    startTransition(async () => {
                      const result = await setUnitDone(unit.id, event.target.checked);
                      setMessage(result.error ?? "");
                    });
                  }}
                />
                {unit.code}
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      <button disabled={pending} className="h-12 rounded-full bg-fill px-6 text-white">
        Save day
      </button>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
    </form>
  );
}
