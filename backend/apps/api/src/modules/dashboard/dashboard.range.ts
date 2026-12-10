// Pure date helpers for the dashboards. Days are VIETNAM calendar days (UTC+7, no DST), because that is what
// a shop owner means by "today"; timestamps in the DB are UTC.

export const DASHBOARD_RANGES = ['7d', '30d', '90d'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];
export const DEFAULT_RANGE: DashboardRange = '7d';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RangeWindow {
  range: DashboardRange;
  from: Date; // start of the first day (UTC instant), inclusive
  days: string[]; // 'YYYY-MM-DD' oldest -> today (length = 7 | 30 | 90)
}

/** Vietnam calendar day ('YYYY-MM-DD') of a UTC instant. */
export function vnDay(d: Date): string {
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Window of the last N Vietnam days INCLUDING today. */
export function buildRange(
  range: DashboardRange,
  now: Date = new Date(),
): RangeWindow {
  const n = Number.parseInt(range, 10);
  const today = Date.parse(`${vnDay(now)}T00:00:00Z`); // VN midnight expressed as if it were UTC
  const days = Array.from({ length: n }, (_, i) =>
    new Date(today - (n - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
  return {
    range,
    from: new Date(Date.parse(`${days[0]}T00:00:00Z`) - VN_OFFSET_MS),
    days,
  };
}

/** Sums `value` per day and returns EVERY day of the window (missing days = 0). */
export function sumByDay<T>(
  rows: T[],
  days: string[],
  at: (r: T) => Date,
  value: (r: T) => number,
): { date: string; revenue: number }[] {
  const totals = new Map<string, number>(days.map((d) => [d, 0]));
  for (const r of rows) {
    const day = vnDay(at(r));
    if (totals.has(day)) totals.set(day, (totals.get(day) ?? 0) + value(r));
  }
  return days.map((date) => ({ date, revenue: totals.get(date) ?? 0 }));
}
