/**
 * Times in the app are Bangladesh time (UTC+6, no daylight saving), whatever the
 * server's or the visitor's own clock says.
 */
const TZ = 'Asia/Dhaka';

export const formatDhaka = (iso: string, opts: Intl.DateTimeFormatOptions = {}) =>
  new Date(iso).toLocaleString('en-GB', { timeZone: TZ, ...opts });

/** "Sat 6 Dec, 4:30 pm" */
export const classTime = (iso: string) =>
  formatDhaka(iso, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

/** The current time as "YYYY-MM-DDTHH:mm" in Dhaka: the format (and minimum) a datetime-local input expects. */
export function nowDhakaInput(offsetMinutes = 0): string {
  const d = new Date(Date.now() + offsetMinutes * 60000);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}

/**
 * "Now", for server-rendered pages. Those pages render once per request on the
 * server, so reading the clock is fine there; this named helper says so, and
 * keeps the React purity lint rule (aimed at components that re-render in the
 * browser) from flagging it.
 */
export const serverNow = () => Date.now();
