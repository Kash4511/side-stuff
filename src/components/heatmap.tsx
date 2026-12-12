import { formatPretty } from "@/lib/dates";
import { buildHeatmap, heatLevel } from "@/lib/scoring";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

export function Heatmap({
  today,
  points,
}: {
  today: string;
  points: { date: string; completion_percent: number; used_freeze: boolean }[];
}) {
  const values = new Map(
    points.map((point) => [
      point.date,
      { percent: point.completion_percent, freeze: point.used_freeze },
    ]),
  );
  const weeks = buildHeatmap(today, values);

  return (
    <div className="overflow-x-auto pb-1">
      <div className="min-w-[760px]">
        <div className="mb-1 flex pl-6">
          {weeks.map((week) => (
            <div key={week.days[0]?.date} className="w-4 shrink-0 text-[10px] text-muted">
              {week.label}
            </div>
          ))}
        </div>
        <div className="flex gap-0">
          <div className="mr-1 flex flex-col gap-[3px] pt-px text-[10px] text-muted">
            {WEEKDAYS.map((label, index) => (
              <span key={`${label}-${index}`} className="h-[13px] w-4 leading-[13px]">
                {index % 2 === 0 ? label : ""}
              </span>
            ))}
          </div>
          <div className="flex gap-[3px]">
            {weeks.map((week) => (
              <div key={week.days[0]?.date ?? week.label} className="flex flex-col gap-[3px]">
                {week.days.map((day) => {
                  const level = day.percent === null ? "none" : String(heatLevel(day.percent));
                  const title =
                    day.percent === null
                      ? formatPretty(day.date)
                      : `${formatPretty(day.date)} · ${Math.round(day.percent)}%${day.freeze ? " · freeze" : ""}`;
                  return (
                    <i
                      key={day.date}
                      title={title}
                      className="heat"
                      data-level={level}
                      data-freeze={day.freeze ? "true" : "false"}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-muted">
        <span>Less</span>
        {(["none", "0", "1", "2", "3", "4"] as const).map((level) => (
          <i key={level} className="heat" data-level={level} />
        ))}
        <span>More</span>
        <span className="ml-2 inline-flex items-center gap-1">
          <i className="heat" data-level="3" data-freeze="true" />
          Freeze
        </span>
      </div>
    </div>
  );
}
