import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";

export const TIMEZONE = "Australia/Brisbane";

/** Today's date in Brisbane as "yyyy-MM-dd". */
export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Program week for a date: 1-based; < 1 before the start, > the program's weeks after the end. */
export function programWeek(startDate: string, dateISO: string): number {
  return Math.floor(differenceInCalendarDays(parseISO(dateISO), parseISO(startDate)) / 7) + 1;
}

/** Monday (start) of a program week as "yyyy-MM-dd". */
export function weekStartDate(startDate: string, week: number): string {
  return format(addDays(parseISO(startDate), (week - 1) * 7), "yyyy-MM-dd");
}

/** Date of a given day offset (0 = Mon … 6 = Sun) in a program week. */
export function weekDayDate(startDate: string, week: number, offset: number): string {
  return format(addDays(parseISO(startDate), (week - 1) * 7 + offset), "yyyy-MM-dd");
}

export function dayOffset(startDate: string, dateISO: string): number {
  const diff = differenceInCalendarDays(parseISO(dateISO), parseISO(startDate));
  return ((diff % 7) + 7) % 7;
}

export function prettyDate(dateISO: string): string {
  return format(parseISO(dateISO), "EEE d MMM");
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const isValidDay = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number.isFinite(parseISO(iso).getTime());
export const isMonday = (iso: string) => isValidDay(iso) && parseISO(iso).getDay() === 1;
