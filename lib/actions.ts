"use server";

import { db } from "@/db";
import { expenses, settings, recurringExpenses } from "@/db/schema";
import { eq, desc, sql, gte, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { currentWeekStart, getMonday } from "@/lib/weeks";
import { format, startOfMonth, endOfMonth, subMonths } from "date-fns";

// ─── Expenses ────────────────────────────────────────────────────────────────

export type ExpenseInput = {
  category: string;
  price: number;
  date: string; // "yyyy-MM-dd"
  description?: string;
  entryType: "photo" | "screenshot" | "manual" | "wallet" | "bank";
};

export async function createExpense(input: ExpenseInput) {
  const weekStart = getMonday(new Date(input.date + "T12:00:00"));
  await db.insert(expenses).values({
    category: input.category,
    price: String(input.price),
    date: input.date,
    description: input.description ?? null,
    entryType: input.entryType,
    weekStart,
  });
  revalidatePath("/");
}

export async function deleteExpense(id: string) {
  await db.delete(expenses).where(eq(expenses.id, id));
  revalidatePath("/");
}

export async function getExpensesByWeek(weekStart: string) {
  return db
    .select()
    .from(expenses)
    .where(eq(expenses.weekStart, weekStart))
    .orderBy(desc(expenses.date), desc(expenses.createdAt));
}

export async function getWeeklyTotal(weekStart: string): Promise<number> {
  const result = await db
    .select({ total: sql<string>`coalesce(sum(${expenses.price}), 0)` })
    .from(expenses)
    .where(eq(expenses.weekStart, weekStart));
  return parseFloat(result[0]?.total ?? "0");
}

export async function getPastWeeks() {
  const thisWeek = currentWeekStart();
  const rows = await db
    .select({
      weekStart: expenses.weekStart,
      total: sql<string>`coalesce(sum(${expenses.price}), 0)`,
      count: sql<string>`count(*)`,
    })
    .from(expenses)
    .groupBy(expenses.weekStart)
    .orderBy(desc(expenses.weekStart));

  return rows.filter((r) => r.weekStart !== thisWeek);
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export async function getSettings() {
  const rows = await db.select().from(settings).where(eq(settings.id, 1));
  if (rows.length === 0) {
    await db.insert(settings).values({ id: 1, weeklyBudget: "500" });
    return { weeklyBudget: 500 };
  }
  return { weeklyBudget: parseFloat(rows[0].weeklyBudget) };
}

export async function updateBudget(budget: number) {
  await db
    .insert(settings)
    .values({ id: 1, weeklyBudget: String(budget) })
    .onConflictDoUpdate({
      target: settings.id,
      set: { weeklyBudget: String(budget), updatedAt: new Date() },
    });
  revalidatePath("/");
  revalidatePath("/settings");
}

// ─── Recurring Expenses ───────────────────────────────────────────────────────

export type RecurringInput = {
  name: string;
  amount: number;
  frequency: "biweekly" | "monthly";
  category: string;
};

export async function getRecurringExpenses() {
  return db.select().from(recurringExpenses).orderBy(recurringExpenses.createdAt);
}

export async function createRecurringExpense(input: RecurringInput) {
  await db.insert(recurringExpenses).values({
    name: input.name,
    amount: String(input.amount),
    frequency: input.frequency,
    category: input.category,
  });
  revalidatePath("/settings");
  revalidatePath("/");
}

export async function deleteRecurringExpense(id: string) {
  await db.delete(recurringExpenses).where(eq(recurringExpenses.id, id));
  revalidatePath("/settings");
  revalidatePath("/");
}

/**
 * Returns the total weekly amortised cost of all recurring expenses:
 * - biweekly: amount / 2
 * - monthly:  amount * 12 / 52
 */
export async function getAmortizedWeeklyCost(): Promise<number> {
  const rows = await db.select().from(recurringExpenses);
  return rows.reduce((sum, r) => {
    const amount = parseFloat(r.amount);
    return sum + (r.frequency === "biweekly" ? amount / 2 : (amount * 12) / 52);
  }, 0);
}

// ─── Monthly Summaries (for Stats page) ───────────────────────────────────────

export type MonthlySummary = {
  month: string;        // "Ene 2026"
  monthKey: string;     // "2026-01"
  variableTotal: number;
  fixedTotal: number;
  totalSpent: number;   // variableTotal + fixedTotal
  monthlyBudget: number;
  savings: number;
  byCategory: { category: string; total: number }[];
};

export async function getMonthlySummaries(monthsBack = 6): Promise<MonthlySummary[]> {
  const { weeklyBudget } = await getSettings();
  const monthlyBudget = weeklyBudget * 52 / 12;

  const recurringRows = await db.select().from(recurringExpenses);
  const monthlyFixed = recurringRows.reduce((sum, r) => {
    const amount = parseFloat(r.amount);
    return sum + (r.frequency === "biweekly" ? amount * 2 : amount);
  }, 0);

  const earliestResult = await db
    .select({ minDate: sql<string>`min(${expenses.date})` })
    .from(expenses);
  const earliestMonthKey = earliestResult[0]?.minDate
    ? format(new Date(earliestResult[0].minDate + "T12:00:00"), "yyyy-MM")
    : null;

  const summaries: MonthlySummary[] = [];

  for (let i = monthsBack - 1; i >= 0; i--) {
    const ref = subMonths(new Date(), i);
    const monthStart = format(startOfMonth(ref), "yyyy-MM-dd");
    const monthEnd = format(endOfMonth(ref), "yyyy-MM-dd");
    const monthKey = format(ref, "yyyy-MM");
    const monthLabel = format(ref, "MMM yyyy");

    const rows = await db
      .select({
        category: expenses.category,
        total: sql<string>`coalesce(sum(${expenses.price}), 0)`,
      })
      .from(expenses)
      .where(
        sql`${expenses.date} >= ${monthStart} and ${expenses.date} <= ${monthEnd}`
      )
      .groupBy(expenses.category);

    const variableTotal = rows.reduce((s, r) => s + parseFloat(r.total), 0);

    // Skip months before the user started using the app
    if (variableTotal === 0 && earliestMonthKey !== null && monthKey < earliestMonthKey) {
      continue;
    }

    const byCategory = rows.map((r) => ({ category: r.category, total: parseFloat(r.total) }));
    const totalSpent = variableTotal + monthlyFixed;
    const savings = monthlyBudget - monthlyFixed - variableTotal;

    summaries.push({
      month: monthLabel,
      monthKey,
      variableTotal,
      fixedTotal: monthlyFixed,
      totalSpent,
      monthlyBudget,
      savings,
      byCategory,
    });
  }

  return summaries;
}
