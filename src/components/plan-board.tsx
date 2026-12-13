"use client";

import { useState, useTransition } from "react";
import { DayTimetable } from "@/components/day-timetable";
import { assignUnit, deleteUnit, saveBoxLabel, savePlan, saveUnit, setUnitDone, unscheduleUnit } from "@/lib/actions";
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

  const planByDate = new Map(plans.map((plan) => [plan.date, plan]));
  const cells = monthGrid(cursor);
  const plan = planByDate.get(day) ?? null;
  const savedBox = plan?.main_study ?? "";
  const [boxDay, setBoxDay] = useState(day);
  const [boxText, setBoxText] = useState(savedBox);
  const [boxBase, setBoxBase] = useState(savedBox);
  if (boxDay !== day) {
    setBoxDay(day);
    setBoxText(savedBox);
    setBoxBase(savedBox);
  } else if (boxBase !== savedBox && boxText === boxBase) {
    setBoxBase(savedBox);
    setBoxText(savedBox);
  } else if (boxBase !== savedBox) {
    setBoxBase(savedBox);
  }
  const activeText = boxDay === day ? boxText : savedBox;
  const leftovers = units.filter((unit) => unit.status === "leftover");
  const dayUnits = units.filter((unit) => unit.scheduled_date === day);
  const done = units.filter((unit) => unit.status === "done" && unit.scheduled_date !== day);

  function shownLabel(iso: string) {
    const saved = planByDate.get(iso)?.main_study?.trim() ?? "";
    const chips = units
      .filter((unit) => unit.scheduled_date === iso)
      .map((unit) => unit.code)
      .join(" + ");
    if (iso === day) return activeText.trim() || chips;
    return saved || chips;
  }

  function place(unitId: string, date: string) {
    setMessage("");
    startTransition(async () => {
      const result = await assignUnit(unitId, date);
      setMessage(result.error ?? "Placed on the day.");
      if (!result.error) setPlacing(null);
    });
  }

  function selectDay(iso: string) {
    setDay(iso);
    if (placing) place(placing, iso);
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-4">
        <header>
          <h1 className="serif text-4xl">Plan</h1>
          <p className="mt-1 text-sm text-muted">
            Pick a day and rewrite the text in its box. Rename a unit, add your own, or move one onto another day.
          </p>
        </header>
        <div className="card p-3 sm:p-4">
          <div className="mb-3 grid grid-cols-[auto_1fr_auto] items-center gap-2">
            <button type="button" className="h-12 rounded-full border border-line px-4 text-sm font-medium" onClick={() => setCursor(addMonths(cursor, -1))}>
              Prev
            </button>
            <p className="serif text-center text-xl">{formatMonth(cursor)} {cursor.slice(0, 4)}</p>
            <button type="button" className="h-12 rounded-full border border-line px-4 text-sm font-medium" onClick={() => setCursor(addMonths(cursor, 1))}>
              Next
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium uppercase tracking-wide text-muted">
            {["M", "T", "W", "T", "F", "S", "S"].map((label, index) => (
              <span key={`${label}-${index}`} className="sm:hidden">{label}</span>
            ))}
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
              <span key={label} className="hidden sm:block">{label}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const label = shownLabel(cell.iso);
              const selectedDay = cell.iso === day;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => selectDay(cell.iso)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const id = event.dataTransfer.getData("text/plain");
                    if (!id) return;
                    setDay(cell.iso);
                    place(id, cell.iso);
                  }}
                  title={label || undefined}
                  className={`min-h-[4.5rem] overflow-hidden rounded-xl border p-1 text-left sm:min-h-24 ${
                    selectedDay ? "border-moss bg-moss-soft" : "border-line bg-paper"
                  } ${cell.inMonth ? "" : "opacity-40"} ${cell.iso === today ? "ring-2 ring-moss" : ""}`}
                >
                  <span className="text-sm font-medium tabular-nums">{Number(cell.iso.slice(8))}</span>
                  {label ? (
                    <span className="mt-1 line-clamp-3 block break-words text-[10px] leading-tight text-ink sm:text-[11px]">{label}</span>
                  ) : selectedDay ? (
                    <span className="mt-1 block text-[10px] leading-tight text-muted">Edit</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <BoxEditor day={day} text={activeText} saved={savedBox} onText={setBoxText} onMessage={setMessage} />
        </div>
        <section className="card space-y-3 p-4">
          <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Units on {formatLong(day)}</h2>
          {dayUnits.length > 0 ? (
            <ul className="space-y-2">
              {dayUnits.map((unit) => (
                <li key={unit.id}>
                  <UnitCard
                    unit={unit}
                    placing={placing === unit.id}
                    onPlace={unit.status === "done" ? undefined : () => setPlacing(unit.id === placing ? null : unit.id)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">None on this day yet. Add one below, or type straight into the box.</p>
          )}
          <NewUnit date={day} submitLabel="Add to this day" />
        </section>
        <DayTimetable
          key={`${day}:${habits.map((habit) => `${habit.id}:${habit.planned_time}:${habit.friday_time}:${habit.name}:${habit.archived_on}`).join("|")}`}
          day={day}
          habits={habits}
        />
        <DayForm
          key={`${day}:${plan?.extra_task ?? ""}:${plan?.job_target ?? 10}:${plan?.is_exam_day ?? false}`}
          day={day}
          plan={plan}
          mainStudy={activeText}
        />
        {message ? <p className="text-sm text-muted">{message}</p> : null}
        {pending ? <p className="text-xs text-muted">Saving…</p> : null}
      </div>

      <aside className="space-y-4">
        <section className="card space-y-3 p-4">
          <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Leftover units</h2>
          {placing ? <p className="text-sm text-moss">Tap a day to place it.</p> : null}
          <ul className="space-y-2">
            {leftovers.map((unit) => (
              <li key={unit.id}>
                <UnitCard unit={unit} placing={placing === unit.id} onPlace={() => setPlacing(unit.id === placing ? null : unit.id)} />
              </li>
            ))}
          </ul>
          {leftovers.length === 0 ? <p className="text-sm text-muted">Nothing waiting.</p> : null}
          <NewUnit submitLabel="Add a unit" />
        </section>
        {done.length > 0 ? (
          <section className="card space-y-3 p-4">
            <h2 className="text-sm uppercase tracking-[0.14em] text-muted">Done</h2>
            <ul className="space-y-2">
              {done.map((unit) => (
                <li key={unit.id}>
                  <UnitCard unit={unit} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </aside>
    </div>
  );
}

function BoxEditor({
  day,
  text,
  saved,
  onText,
  onMessage,
}: {
  day: string;
  text: string;
  saved: string;
  onText: (text: string) => void;
  onMessage: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();

  function commit(nextText: string) {
    const next = nextText.trim();
    if (next === saved.trim()) {
      onText(saved);
      return;
    }
    if (next.length > 160) {
      onMessage("Keep the box under 160 characters.");
      return;
    }
    onMessage("");
    startTransition(async () => {
      const result = await saveBoxLabel(day, next);
      onMessage(result.error ?? "Box saved.");
    });
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Box for {formatLong(day)}</span>
        <input
          value={text}
          onChange={(event) => onText(event.target.value)}
          onBlur={() => commit(text)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          placeholder="IRS unit 3"
          aria-label={`Box label for ${formatLong(day)}`}
          className="h-12 w-full rounded-2xl border border-line bg-paper px-3"
        />
      </label>
      <p className="mt-2 text-xs text-muted">This is the text inside the selected day. The next day has its own box.</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => commit(text)}
          className="h-12 flex-1 rounded-full bg-fill text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save box"}
        </button>
        <button
          type="button"
          disabled={pending || text.trim() === ""}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onText("");
            commit("");
          }}
          className="h-12 rounded-full border border-line px-4 text-sm font-medium disabled:opacity-60"
        >
          Clear
        </button>
      </div>
    </div>
  );
}

function UnitCard({
  unit,
  placing = false,
  onPlace,
}: {
  unit: StudyUnit;
  placing?: boolean;
  onPlace?: () => void;
}) {
  const [code, setCode] = useState(unit.code);
  const [title, setTitle] = useState(unit.title);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function save(nextCode = code, nextTitle = title) {
    const name = nextCode.trim();
    const subject = nextTitle.trim();
    if (!name) {
      setNote("Give it a name.");
      return;
    }
    if (name === unit.code && subject === unit.title) return;
    setNote("");
    startTransition(async () => {
      const result = await saveUnit({ id: unit.id, code: name, title: subject });
      setNote(result.error ?? "Unit saved.");
    });
  }

  return (
    <div className={`rounded-2xl border p-3 ${placing ? "border-moss bg-moss-soft" : "border-line"}`}>
      <div className="grid gap-2">
        <input
          value={code}
          aria-label="Unit name"
          onChange={(event) => setCode(event.target.value)}
          onBlur={() => save(code, title)}
          className="h-12 w-full rounded-xl border border-line bg-paper px-3 text-sm"
        />
        <input
          value={title}
          aria-label="Unit subject"
          placeholder="Subject"
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => save(code, title)}
          className="h-12 w-full rounded-xl border border-line bg-paper px-3 text-sm"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {unit.scheduled_date || unit.status === "done" ? (
          <label className="flex h-12 items-center gap-2 rounded-full border border-line px-3 text-sm">
            <input
              type="checkbox"
              checked={unit.status === "done"}
              disabled={pending}
              className="h-5 w-5 accent-moss"
              onChange={(event) => {
                setNote("");
                startTransition(async () => {
                  const result = await setUnitDone(unit.id, event.target.checked);
                  if (result.error) setNote(result.error);
                });
              }}
            />
            Done
          </label>
        ) : null}
        {onPlace ? (
          <button
            type="button"
            draggable
            disabled={pending}
            onDragStart={(event) => event.dataTransfer.setData("text/plain", unit.id)}
            onClick={onPlace}
            className="h-12 rounded-full border border-line px-3 text-sm font-medium"
          >
            {placing ? "Tap a day" : unit.scheduled_date ? "Move" : "Place on a day"}
          </button>
        ) : null}
        {unit.scheduled_date && unit.status !== "done" ? (
          <button
            type="button"
            disabled={pending}
            className="h-12 rounded-full border border-line px-3 text-sm font-medium"
            onClick={() => {
              setNote("");
              startTransition(async () => {
                const result = await unscheduleUnit(unit.id);
                setNote(result.error ?? "Removed from the day.");
              });
            }}
          >
            Remove from day
          </button>
        ) : null}
        <button
          type="button"
          disabled={pending}
          className="h-12 rounded-full border border-line px-3 text-sm font-medium"
          onClick={() => {
            setNote("");
            startTransition(async () => {
              const result = await deleteUnit(unit.id);
              setNote(result.error ?? "Unit deleted.");
            });
          }}
        >
          Delete
        </button>
      </div>
      {note ? <p className="mt-2 text-xs text-muted">{note}</p> : null}
    </div>
  );
}

function NewUnit({ date, submitLabel }: { date?: string; submitLabel: string }) {
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="grid gap-2 border-t border-line pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        setNote("");
        startTransition(async () => {
          const result = await saveUnit({ code, title, date: date ?? null });
          if (result.error) setNote(result.error);
          else {
            setCode("");
            setTitle("");
            setNote(date ? "Added to this day." : "Unit added.");
          }
        });
      }}
    >
      <input
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder="Unit name, like IRS unit 3"
        aria-label="New unit name"
        className="h-12 w-full rounded-xl border border-line bg-paper px-3 text-sm"
      />
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Subject (optional)"
        aria-label="New unit subject"
        className="h-12 w-full rounded-xl border border-line bg-paper px-3 text-sm"
      />
      <button disabled={pending} className="h-12 rounded-full bg-fill text-sm font-medium text-white disabled:opacity-60">
        {pending ? "Adding…" : submitLabel}
      </button>
      {note ? <p className="text-sm text-muted">{note}</p> : null}
    </form>
  );
}

function DayForm({
  day,
  plan,
  mainStudy,
}: {
  day: string;
  plan: DailyPlan | null;
  mainStudy: string;
}) {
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
            main_study: mainStudy,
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
        <span className="mb-1 block text-muted">Extra task</span>
        <input value={extra} onChange={(event) => setExtra(event.target.value)} className="h-12 w-full rounded-2xl border border-line bg-paper px-3" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Note</span>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-20 w-full rounded-2xl border border-line bg-paper px-3 py-2" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Job target</span>
        <input type="number" min={0} value={target} onChange={(event) => setTarget(Number(event.target.value))} className="h-12 w-full rounded-2xl border border-line bg-paper px-3 sm:w-28" />
      </label>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="flex min-h-12 items-center gap-2 rounded-2xl border border-line px-3 text-sm">
          <input type="checkbox" checked={exam} onChange={(event) => setExam(event.target.checked)} className="h-5 w-5 accent-moss" />
          Exam day
        </label>
        <label className="flex min-h-12 items-center gap-2 rounded-2xl border border-line px-3 text-sm">
          <input type="checkbox" checked={mainDone} onChange={(event) => setMainDone(event.target.checked)} className="h-5 w-5 accent-moss" />
          Focus done
        </label>
        <label className="flex min-h-12 items-center gap-2 rounded-2xl border border-line px-3 text-sm">
          <input type="checkbox" checked={extraDone} onChange={(event) => setExtraDone(event.target.checked)} className="h-5 w-5 accent-moss" />
          Extra done
        </label>
      </div>
      <button disabled={pending} className="h-12 w-full rounded-full bg-fill text-sm font-medium text-white disabled:opacity-60">
        {pending ? "Saving…" : "Save day"}
      </button>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
    </form>
  );
}
