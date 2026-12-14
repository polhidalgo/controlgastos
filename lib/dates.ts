import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import type { StrengthDay } from "./program";
import { TOTAL_WEEKS } from "./program";

export const TIMEZONE = "Australia/Brisbane";

/** Today's date in Brisbane as "yyyy-MM-dd". */
export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Program week for a date: 1-based; < 1 before the start, > 8 after the end. */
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

export const DAY_OFFSET: Record<StrengthDay | "COND", number> = { A: 0, B: 2, C: 4, COND: 5 };

export type DayPlan =
  | { type: "strength"; day: StrengthDay }
  | { type: "mat"; optionalConditioning: boolean }
  | { type: "conditioning" }
  | { type: "rest" };

/** What the template schedules on a given day offset (0 = Monday). */
export function planForOffset(offset: number): DayPlan {
  switch (offset) {
    case 0: return { type: "strength", day: "A" };
    case 1: return { type: "mat", optionalConditioning: false };
    case 2: return { type: "strength", day: "B" };
    case 3: return { type: "mat", optionalConditioning: true };
    case 4: return { type: "strength", day: "C" };
    case 5: return { type: "conditioning" };
    default: return { type: "rest" };
  }
}

export function dayOffset(startDate: string, dateISO: string): number {
  const diff = differenceInCalendarDays(parseISO(dateISO), parseISO(startDate));
  return ((diff % 7) + 7) % 7;
}

export function clampWeek(week: number): number {
  return Math.min(Math.max(week, 1), TOTAL_WEEKS);
}

export function prettyDate(dateISO: string): string {
  return format(parseISO(dateISO), "EEE d MMM");
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
