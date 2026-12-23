const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A moment ahead in a sentence: the time today, with the weekday in the days after, and with the day once the weekday comes around again. */
export function clockWords(at: number, now: number): string {
  const [date, today] = [new Date(at), new Date(now)];
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (date.toDateString() === today.toDateString()) return time;
  const nextWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
  return `${date < nextWeek ? (DAYS[date.getDay()] ?? "") : `${date.getDate()} ${MONTHS[date.getMonth()] ?? ""}`} ${time}`;
}
