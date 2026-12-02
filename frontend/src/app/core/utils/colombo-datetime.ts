/**
 * Meal Connect donation date/time helpers.
 *
 * Donation windows are entered and displayed in the canonical business
 * timezone (Asia/Colombo, UTC+05:30), independently of the browser's
 * configured timezone. API values must carry an explicit offset.
 */

export const COLOMBO_UTC_OFFSET = '+05:30';

const LOCAL_DATE_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  const days = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  return days[month - 1];
}

/**
 * Convert an HTML datetime-local value representing Asia/Colombo time to an
 * ISO 8601 timestamp with the explicit +05:30 offset required by the API.
 *
 * Returns null for an invalid or incomplete value.
 */
export function colomboLocalToIso(value: string): string | null {
  const match = LOCAL_DATE_TIME_PATTERN.exec(value.trim());

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  const seconds = match[6] ?? '00';

  return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${seconds}${COLOMBO_UTC_OFFSET}`;
}

/**
 * Resolve a Colombo-local datetime-local value to an epoch value suitable for
 * chronological comparison.
 */
export function colomboLocalToEpoch(value: string): number | null {
  const iso = colomboLocalToIso(value);

  if (iso === null) {
    return null;
  }

  const epoch = Date.parse(iso);

  return Number.isNaN(epoch) ? null : epoch;
}

/**
 * A pickup deadline is expired when the current instant is at or beyond it.
 * The frontend check is only a user-interface hint; the backend remains
 * authoritative.
 */
export function isDeadlineReached(isoTimestamp: string, now: number = Date.now()): boolean {
  const deadline = Date.parse(isoTimestamp);

  return Number.isNaN(deadline) || deadline <= now;
}
