"use server";

import { db } from "@/db";
import { expenses, settings } from "@/db/schema";
import { eq, desc, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { currentWeekStart, getMonday } from "@/lib/weeks";

// ─── Expenses ────────────────────────────────────────────────────────────────

export type ExpenseInput = {
  category: string;
  price: number;
  date: string; // "yyyy-MM-dd"
  description?: string;
  entryType: "photo" | "screenshot" | "manual";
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
