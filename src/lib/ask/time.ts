/* ===========================================================================
   Months, seasons and opening hours, read from the strings the database holds.
   Pure and conservative: when a string cannot be read with confidence the
   function returns null and the caller says nothing, rather than guessing.
   =========================================================================== */

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const MONTH_INDEX: Record<string, number> = {};
MONTH_NAMES.forEach((m, i) => {
  MONTH_INDEX[m.toLowerCase()] = i + 1;
  MONTH_INDEX[m.slice(0, 3).toLowerCase()] = i + 1;
});
MONTH_INDEX.sept = 9;

export function monthName(m: number): string {
  return MONTH_NAMES[(m - 1 + 12) % 12]!;
}

/** "jan" | "January" -> 1. Null for anything else. */
export function monthFromWord(word: string): number | null {
  return MONTH_INDEX[word.toLowerCase()] ?? null;
}

/** Inclusive month range that may wrap the year: 10..3 = Oct, Nov, Dec, Jan, Feb, Mar. */
export function monthRange(from: number, to: number): number[] {
  const out: number[] = [];
  let m = from;
  for (let i = 0; i < 12; i++) {
    out.push(m);
    if (m === to) break;
    m = (m % 12) + 1;
  }
  return out;
}

/**
 * Months named by a season string as editors write it: "October to March",
 * "November to February", "March–April (Chaitra)", "Oct-Mar", "December".
 * Returns [] when no month is named.
 */
export function monthsInText(text: string | null | undefined): number[] {
  if (!text) return [];
  const words = [...text.matchAll(/[A-Za-z]+/g)].map((m) => ({ w: m[0], i: m.index ?? 0 }));
  const found = words
    .map((x) => ({ m: monthFromWord(x.w), i: x.i, len: x.w.length }))
    .filter((x): x is { m: number; i: number; len: number } => x.m !== null);
  if (found.length === 0) return [];
  // "A to B" / "A–B" / "A - B" between two consecutive month words is a range.
  const out = new Set<number>();
  for (let k = 0; k < found.length; k++) {
    const a = found[k]!;
    const b = found[k + 1];
    if (b) {
      const between = text.slice(a.i + a.len, b.i);
      if (/^\s*(?:to|till|until|through|–|—|-)\s*$/i.test(between)) {
        for (const m of monthRange(a.m, b.m)) out.add(m);
        k++;
        continue;
      }
    }
    out.add(a.m);
  }
  return [...out];
}

/* ── opening hours ───────────────────────────────────────────────────────── */

export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const WEEKDAY_NAMES: Record<Weekday, string> = {
  sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday',
};

const DAY_WORD: Record<string, Weekday> = {
  sun: 'sun', sunday: 'sun', sundays: 'sun',
  mon: 'mon', monday: 'mon', mondays: 'mon',
  tue: 'tue', tues: 'tue', tuesday: 'tue', tuesdays: 'tue',
  wed: 'wed', wednesday: 'wed', wednesdays: 'wed',
  thu: 'thu', thur: 'thu', thurs: 'thu', thursday: 'thu', thursdays: 'thu',
  fri: 'fri', friday: 'fri', fridays: 'fri',
  sat: 'sat', saturday: 'sat', saturdays: 'sat',
};

export function weekdayFromWord(w: string): Weekday | null {
  return DAY_WORD[w.toLowerCase()] ?? null;
}

/** Days an hours string says the place is closed: "11:00–20:00, closed Sun" -> ['sun']. */
export function closedDays(hours: string): Weekday[] {
  const out: Weekday[] = [];
  for (const m of hours.matchAll(/closed\s+(?:on\s+)?([A-Za-z]+)(?:\s*(?:and|&|,)\s*([A-Za-z]+))?/gi)) {
    for (const w of [m[1], m[2]]) {
      const d = w ? weekdayFromWord(w) : null;
      if (d && !out.includes(d)) out.push(d);
    }
  }
  return out;
}

/** Minutes after midnight for "8:00" / "17:30". */
function mins(h: string, m: string): number {
  return Number(h) * 60 + Number(m);
}

export interface HoursSpan {
  /** Minutes after midnight. */
  opens: number | null;
  /** Minutes after midnight; above 1440 when it closes after midnight. */
  closes: number | null;
}

/**
 * First opening and last closing time in an hours string. "19:00–01:00"
 * closes at 25:00 (1500). "Sunrise–sunset", "Open air, all day" -> nulls.
 */
export function hoursSpan(hours: string): HoursSpan {
  const times = [...hours.matchAll(/(\d{1,2}):(\d{2})/g)].map((m) => mins(m[1]!, m[2]!));
  if (times.length < 2) return { opens: times[0] ?? null, closes: null };
  const opens = times[0]!;
  let closes = times[times.length - 1]!;
  if (closes <= opens) closes += 1440;
  return { opens, closes };
}

export function clock(minutes: number): string {
  const m = minutes % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** Today's weekday in India (the site's home time zone). */
export function weekdayInIndia(now: Date): Weekday {
  const d = new Date(now.getTime() + 330 * 60 * 1000);
  return WEEKDAYS[d.getUTCDay()]!;
}

export function monthInIndia(now: Date): number {
  return new Date(now.getTime() + 330 * 60 * 1000).getUTCMonth() + 1;
}
