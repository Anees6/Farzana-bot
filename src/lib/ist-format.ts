const IST_TZ = 'Asia/Kolkata';

function toDate(value: string | number | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Formats any timestamp STRICTLY in India Standard Time (IST) 12-hour format.
 * Example: "12:45 PM", "9:08 AM" (NEVER 24-hour).
 */
export function formatIstTime12h(value: string | number | Date): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TZ,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Returns YYYY-MM-DD in IST for reliable date grouping between messages.
 */
export function getIstDateKey(value: string | number | Date): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Formats a subtle centered date divider label in IST.
 * Examples: "Today · Dec 25, 2026", "Yesterday · Dec 24, 2026", "Dec 20, 2026"
 */
export function formatIstDateDivider(value: string | number | Date, now = new Date()): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';

  const key = getIstDateKey(date);
  const todayKey = getIstDateKey(now);
  const yesterdayKey = getIstDateKey(new Date(now.getTime() - 24 * 60 * 60 * 1000));

  const pretty = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TZ,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);

  if (key === todayKey) return `Today · ${pretty}`;
  if (key === yesterdayKey) return `Yesterday · ${pretty}`;
  return pretty;
}

/**
 * Full IST date + 12-hour time string for Login History / Sessions.
 * Example: "Dec 25, 2026 · 1:42 PM IST"
 */
export function formatIstDateTime12h(value: string | number | Date): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  const datePart = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TZ,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  const timePart = formatIstTime12h(date);
  return `${datePart} · ${timePart} IST`;
}
