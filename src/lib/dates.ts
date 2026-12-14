/** Civil dates are YYYY-MM-DD in the user's timezone, never the UTC date. */

export function todayISO(timeZone = "Asia/Kolkata"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, day));
  return date.toISOString().slice(0, 10);
}

export function diffDays(later: string, earlier: string): number {
  const a = Date.parse(`${later}T00:00:00Z`);
  const b = Date.parse(`${earlier}T00:00:00Z`);
  return Math.round((a - b) / 86_400_000);
}

/** Monday = 0 … Sunday = 6. The weekday of a civil date does not depend on timezone. */
export function mondayIndex(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  const sunday0 = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (sunday0 + 6) % 7;
}

export function isFriday(iso: string): boolean {
  return mondayIndex(iso) === 4;
}

export function weekRange(today: string, which: "this" | "last"): { start: string; end: string } {
  const monday = addDays(today, -mondayIndex(today));
  if (which === "this") return { start: monday, end: today };
  return { start: addDays(monday, -7), end: addDays(monday, -1) };
}

export function monthStart(today: string): string {
  return `${today.slice(0, 8)}01`;
}

export function formatPretty(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function formatMonth(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
    month: "short",
    timeZone: "UTC",
  });
}

export function formatLong(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

export function clampToRecent(iso: string | undefined, today: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return today;
  const oldest = addDays(today, -6);
  if (iso > today) return today;
  if (iso < oldest) return oldest;
  return iso;
}

export function recentDays(today: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(today, index - 6));
}

/** UTC instant for a clock time on a civil date in `timeZone`. */
export function instantInZone(iso: string, minutes: number, timeZone: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  const whole = Math.max(0, Math.round(minutes));
  const wall = Date.UTC(year, month - 1, day, 0, whole, 0);
  const offset = (utc: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(utc));
    const pick = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? "0");
    let hour = pick("hour");
    if (hour === 24) hour = 0;
    const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"), hour, pick("minute"), pick("second"));
    return asUtc - utc;
  };
  let utc = wall - offset(wall);
  utc = wall - offset(utc);
  return utc;
}

export function nowMinutes(timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  let hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  if (hour === 24) hour = 0;
  return hour * 60 + minute;
}

export function monthGrid(anchor: string): { iso: string; inMonth: boolean }[] {
  const start = `${anchor.slice(0, 8)}01`;
  const [year, month] = start.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lead = mondayIndex(start);
  const cells: { iso: string; inMonth: boolean }[] = [];
  for (let i = 0; i < lead; i += 1) {
    cells.push({ iso: addDays(start, i - lead), inMonth: false });
  }
  for (let day = 0; day < daysInMonth; day += 1) {
    cells.push({ iso: addDays(start, day), inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const last = cells[cells.length - 1].iso;
    cells.push({ iso: addDays(last, 1), inMonth: false });
  }
  return cells;
}

export function finalsLabel(today: string, examDate: string): string {
  const days = diffDays(examDate, today);
  if (days > 1) return `Finals start in ${days} days`;
  if (days === 1) return "Finals start tomorrow";
  if (days === 0) return "Finals start today";
  return "Finals have started";
}
