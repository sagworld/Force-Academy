export const IST_TIME_ZONE = "Asia/Kolkata";

export function istDateKey(date: Date, timeZone = IST_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function formatIstDate(date: Date, locale = "en-IN"): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: IST_TIME_ZONE,
  }).format(date);
}
