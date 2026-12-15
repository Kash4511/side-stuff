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
      <GrowthCard title="Salah" hint="Share of prayer times you completed" points={salah} stroke="var(--accent)" fill="var(--accent-soft)" />
      <GrowthCard title="Tasks" hint="Share of other scheduled tasks you finished" points={tasks} stroke="var(--text)" fill="color-mix(in srgb, var(--text) 12%, transparent)" />
    </section>
  );
}

function GrowthCard({
  title,
  hint,
  points,
  stroke,
  fill,
}: {
  title: string;
  hint: string;
  points: WeekPoint[];
  stroke: string;
  fill: string;
}) {
  const known = points.filter((point) => point.percent !== null);
  const latest = known.at(-1)?.percent ?? null;
  const previous = known.length > 1 ? known.at(-2)?.percent ?? null : null;
  const delta = latest !== null && previous !== null ? latest - previous : null;

  return (
    <article className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm uppercase tracking-[0.14em] text-muted">{title}</h2>
          <p className="mt-1 text-sm text-muted">{hint}</p>
        </div>
        <div className="text-right">
          <p className="serif text-3xl tabular-nums">{latest === null ? "—" : `${latest}%`}</p>
          <p className="text-xs text-muted">
            {delta === null ? "This week" : `${delta > 0 ? "+" : ""}${delta}% vs last week`}
          </p>
        </div>
      </div>
      {known.length < 2 ? (
        <p className="mt-6 text-sm text-muted">A second week of check-ins will draw the line.</p>
      ) : (
        <Chart points={points} stroke={stroke} fill={fill} />
      )}
    </article>
  );
}

function Chart({ points, stroke, fill }: { points: WeekPoint[]; stroke: string; fill: string }) {
  const width = 320;
  const height = 112;
  const pad = 8;
  const step = points.length > 1 ? (width - pad * 2) / (points.length - 1) : 0;
  const coords = points.map((point, index) => {
    if (point.percent === null) return null;
    const x = pad + index * step;
    const y = pad + (1 - point.percent / 100) * (height - pad * 2);
    return { x, y };
  });
  const line = coords
    .map((point) => (point ? `${point.x.toFixed(1)},${point.y.toFixed(1)}` : null))
    .filter((point): point is string => Boolean(point))
    .join(" ");
  const drawn = coords.filter((point): point is { x: number; y: number } => point !== null);
  const area =
    drawn.length > 0
      ? `M ${drawn[0].x} ${height - pad} L ${drawn.map((point) => `${point.x} ${point.y}`).join(" L ")} L ${drawn[drawn.length - 1].x} ${height - pad} Z`
      : "";

  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-28 w-full" role="img" aria-label="Weekly consistency">
        <path d={area} fill={fill} />
        <polyline points={line} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {coords.map((point, index) =>
          point ? <circle key={points[index].label} cx={point.x} cy={point.y} r="3" fill={stroke} /> : null,
        )}
      </svg>
      <div className="mt-1 flex justify-between gap-1 text-[10px] text-muted">
        {points.map((point, index) => (
          <span key={`${point.label}-${index}`} className="w-8 truncate text-center">
            {index % 2 === 0 ? point.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
