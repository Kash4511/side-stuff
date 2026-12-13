"use client";

import { formatTime } from "@/lib/format";

export function HabitRow({
  name,
  category,
  time,
  type,
  value,
  target,
  excluded,
  overdue,
  upNext,
  popping,
  readOnly,
  onToggle,
  onChange,
}: {
  name: string;
  category: string;
  time: string | null;
  type: "checkbox" | "counter";
  value: number;
  target: number;
  excluded: boolean;
  overdue: boolean;
  upNext: boolean;
  popping: boolean;
  readOnly?: boolean;
  onToggle?: () => void;
  onChange?: (value: number) => void;
}) {
  const done = !excluded && (type === "counter" ? value >= target : value >= 1);

  return (
    <li
      className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 ${
        overdue
          ? "border-amber/50 bg-amber-soft"
          : upNext
            ? "border-moss/40 bg-moss-soft"
            : "border-line bg-card"
      } ${excluded ? "opacity-70" : ""}`}
    >
      <time className="w-16 shrink-0 text-xs tabular-nums text-muted">
        {time ? formatTime(time) : "—"}
      </time>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-[15px] ${done ? "text-muted line-through decoration-moss/50" : "text-ink"}`}>
          {name}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted">
          <span>{category}</span>
          {overdue ? <span className="text-amber">Overdue</span> : null}
          {upNext ? <span className="text-moss">Up next</span> : null}
          {excluded ? <span>Skipped</span> : null}
        </p>
      </div>
      {type === "counter" && !excluded ? (
        <div className="flex items-center gap-1">
          <RoundButton label="Decrease" disabled={readOnly || value <= 0} onClick={() => onChange?.(value - 1)}>
            −
          </RoundButton>
          <span className="w-12 text-center text-sm tabular-nums">
            {value}/{target}
          </span>
          <RoundButton label="Increase" disabled={readOnly} onClick={() => onChange?.(value + 1)}>
            +
          </RoundButton>
        </div>
      ) : (
        <button
          type="button"
          disabled={readOnly}
          onClick={onToggle}
          aria-pressed={done}
          aria-label={excluded ? `Count ${name}` : done ? `Uncheck ${name}` : `Check ${name}`}
          className={`grid h-12 w-12 place-items-center rounded-2xl border text-lg ${popping ? "pop" : ""} ${
            done ? "border-moss bg-fill text-white" : "border-line bg-paper text-transparent"
          } disabled:cursor-default`}
        >
          ✓
        </button>
      )}
    </li>
  );
}

function RoundButton({
  children,
  label,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-12 w-12 place-items-center rounded-full border border-line bg-paper text-lg disabled:opacity-40"
    >
      {children}
    </button>
  );
}
