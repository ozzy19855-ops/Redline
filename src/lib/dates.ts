// Local calendar days as YYYY-MM-DD strings, so streaks follow the learner's own midnight.

const pad = (n: number) => String(n).padStart(2, "0");

export const dayString = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const today = () => dayString(new Date());

function parse(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(day: string, n: number) {
  const date = parse(day);
  date.setDate(date.getDate() + n);
  return dayString(date);
}

/** Whole days from `a` to `b` (positive when b is later). */
export const dayDiff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);

export const weekdayShort = (day: string) => parse(day).toLocaleDateString(undefined, { weekday: "narrow" });
