"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { savePlan, setUnitDone } from "@/lib/actions";
import type { DailyPlan, StudyUnit } from "@/lib/types";

export function FocusCard({
  date,
  plan,
  units,
}: {
  date: string;
  plan: DailyPlan | null;
  units: StudyUnit[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  if (!plan && units.length === 0) {
    return (
      <section className="card p-4">
        <p className="text-sm text-muted">No focus for this day.</p>
        <Link href={`/plan?d=${date}`} className="mt-2 inline-block text-sm text-moss-strong">
          Add one on the plan
        </Link>
      </section>
    );
  }

  function persist(patch: Partial<DailyPlan>) {
    setError("");
    startTransition(async () => {
      const result = await savePlan({
        date,
        main_study: patch.main_study ?? plan?.main_study ?? "",
        extra_task: patch.extra_task ?? plan?.extra_task ?? "",
        notes: patch.notes ?? plan?.notes ?? "",
        job_target: patch.job_target ?? plan?.job_target ?? 10,
        is_exam_day: patch.is_exam_day ?? plan?.is_exam_day ?? false,
        main_done: patch.main_done ?? plan?.main_done ?? false,
        extra_done: patch.extra_done ?? plan?.extra_done ?? false,
      });
      if (result.error) setError(result.error);
    });
  }

  return (
    <section className="card rise p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium uppercase tracking-[0.14em] text-muted">Today&apos;s focus</h2>
        <Link href={`/plan?d=${date}`} className="text-sm text-moss-strong">
          Edit
        </Link>
      </div>
      {plan?.is_exam_day ? (
        <p className="mt-2 text-sm text-amber">Exam day. Study session 1 is skipped and does not count.</p>
      ) : null}
      {plan?.main_study ? (
        <label className="mt-3 flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 accent-moss"
            checked={plan.main_done}
            disabled={pending || units.length > 0}
            onChange={(event) => persist({ main_done: event.target.checked })}
          />
          <span>
            <span className="block text-lg text-ink">{plan.main_study}</span>
            {plan.notes ? <span className="mt-1 block text-sm text-muted">{plan.notes}</span> : null}
          </span>
        </label>
      ) : null}
      {units.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {units.map((unit) => (
            <li key={unit.id}>
              <label className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-moss"
                  checked={unit.status === "done"}
                  disabled={pending}
                  onChange={(event) => {
                    setError("");
                    startTransition(async () => {
                      const result = await setUnitDone(unit.id, event.target.checked);
                      if (result.error) setError(result.error);
                    });
                  }}
                />
                <span>
                  {unit.code}
                  <span className="text-muted"> · {unit.title}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {plan?.extra_task ? (
        <label className="mt-3 flex items-start gap-3 border-t border-line pt-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 accent-moss"
            checked={plan.extra_done}
            disabled={pending}
            onChange={(event) => persist({ extra_done: event.target.checked })}
          />
          <span>
            <span className="text-muted">Extra · </span>
            {plan.extra_task}
          </span>
        </label>
      ) : null}
      {plan ? (
        <p className="mt-3 text-xs text-muted">Job applications target today: {plan.job_target}</p>
      ) : null}
      {error ? <p className="mt-2 text-sm text-amber">{error}</p> : null}
    </section>
  );
}
