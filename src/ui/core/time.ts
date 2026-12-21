const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const clock = (date: Date): string => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
const dayOf = (date: Date): string => `${date.getDate()} ${MONTHS[date.getMonth()] ?? ""}`;

/** A moment as a list shows it: the time today, "Yesterday", the day, and the year once it is another. */
export function shortTime(at: number, now: number): string {
  const date = new Date(at);
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) return clock(date);
  if (date.toDateString() === new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).toDateString()) return "Yesterday";
  return date.getFullYear() === today.getFullYear() ? dayOf(date) : `${dayOf(date)} ${date.getFullYear()}`;
}

/** The whole moment, for a tooltip. */
export const fullTime = (at: number): string => {
  const date = new Date(at);
  return `${dayOf(date)} ${date.getFullYear()}, ${clock(date)}`;
};
