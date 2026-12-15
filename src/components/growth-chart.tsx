import { ProgressRing } from "@/components/progress-ring";

export type WeekPoint = {
  label: string;
  percent: number | null;
};

export function GrowthCharts({
  salah,
  tasks,
}: {
  salah: WeekPoint[];
  tasks: WeekPoint[];
}) {
  return (
    <section className="grid gap-3 lg:grid-cols-2">
      <GrowthCard title="Salah" hint="Prayer times you completed" points={salah} tone="salah" />
      <GrowthCard title="Tasks" hint="Other tasks you finished" points={tasks} tone="task" />
    </section>
  );
}

function GrowthCard({
  title,
  hint,
  points,
  tone,
}: {
  title: string;
  hint: string;
  points: WeekPoint[];
  tone: "salah" | "task";
}) {
  const known = points.filter((point) => point.percent !== null);
  const latest = known.at(-1)?.percent ?? null;
  const previous = known.length > 1 ? known.at(-2)?.percent ?? null : null;
  const delta = latest !== null && previous !== null ? latest - previous : null;

  return (
    <article className="card p-4">
      <h2 className="text-sm uppercase tracking-[0.14em] text-muted">{title}</h2>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      {latest === null ? (
        <p className="mt-6 text-sm text-muted">Nothing scheduled across these weeks yet.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex items-center gap-3">
            <ProgressRing percent={latest} size={92} />
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted">This week</p>
              <p className="mt-1 text-sm text-ink">
                {delta === null ? "First week on the chart" : delta === 0 ? "Same as last week" : `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)}% from last week`}
              </p>
            </div>
          </div>
          <Bars points={points} tone={tone} />
        </div>
      )}
    </article>
  );
}

function Bars({ points, tone }: { points: WeekPoint[]; tone: "salah" | "task" }) {
  const filled = tone === "salah" ? "bg-fill" : "bg-ink";
  const faded = tone === "salah" ? "bg-moss/45" : "bg-ink/25";
  return (
    <div className="min-w-0 flex-1">
      <div className="flex h-28 items-end gap-1 border-b border-line">
        {points.map((point, index) => {
          const last = index === points.length - 1;
          const height = point.percent === null ? 0 : Math.max(point.percent, 8);
          return (
            <div key={`${point.label}-${index}`} className="flex h-full min-w-0 flex-1 items-end" title={point.percent === null ? point.label : `${point.label} · ${point.percent}%`}>
              <div
                className={`w-full rounded-t-md ${last ? filled : faded}`}
                style={{ height: `${height}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1">
        {points.map((point, index) => (
          <span key={`${point.label}-label-${index}`} className="min-w-0 flex-1 truncate text-center text-[10px] text-muted">
            {point.percent === null ? "—" : `${point.percent}`}
          </span>
        ))}
      </div>
      <div className="mt-0.5 flex gap-1">
        {points.map((point, index) => (
          <span key={`${point.label}-week-${index}`} className="min-w-0 flex-1 truncate text-center text-[10px] text-muted">
            {point.label}
          </span>
        ))}
      </div>
    </div>
  );
}
