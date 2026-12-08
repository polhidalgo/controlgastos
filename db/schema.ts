import { pgTable, uuid, text, numeric, date, pgEnum, timestamp, integer } from "drizzle-orm/pg-core";

export const entryTypeEnum = pgEnum("entry_type", ["photo", "screenshot", "manual", "wallet", "bank"]);
export const frequencyEnum = pgEnum("frequency", ["biweekly", "monthly"]);

export const expenses = pgTable("expenses", {
  id: uuid("id").defaultRandom().primaryKey(),
  category: text("category").notNull(),
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  date: date("date").notNull(),
  description: text("description"),
  entryType: entryTypeEnum("entry_type").notNull().default("manual"),
  weekStart: date("week_start").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  weeklyBudget: numeric("weekly_budget", { precision: 10, scale: 2 }).notNull().default("500"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const recurringExpenses = pgTable("recurring_expenses", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  frequency: frequencyEnum("frequency").notNull(),
  category: text("category").notNull().default("Utilities"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
