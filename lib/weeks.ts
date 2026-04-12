import { startOfWeek, format } from "date-fns";

/** Returns the Monday of the week for a given date, as "yyyy-MM-dd" */
export function getMonday(date: Date): string {
  const monday = startOfWeek(date, { weekStartsOn: 1 });
  return format(monday, "yyyy-MM-dd");
}

/** Returns today's Monday as "yyyy-MM-dd" */
export function currentWeekStart(): string {
  return getMonday(new Date());
}

// ─── Category helpers ─────────────────────────────────────────────────────────

export type Category = {
  label: string;
  icon: string;
  bg: string;
  text: string;
  border: string;
};

export const CATEGORIES: Category[] = [
  { label: "Groceries",     icon: "🛒", bg: "bg-emerald-500/10",  text: "text-emerald-400", border: "border-emerald-800" },
  { label: "Restaurant",    icon: "🍽️",  bg: "bg-orange-500/10",  text: "text-orange-400",  border: "border-orange-800"  },
  { label: "Transport",     icon: "🚗", bg: "bg-blue-500/10",     text: "text-blue-400",    border: "border-blue-800"    },
  { label: "Coffee",        icon: "☕", bg: "bg-amber-500/10",    text: "text-amber-400",   border: "border-amber-800"   },
  { label: "Entertainment", icon: "🎬", bg: "bg-purple-500/10",   text: "text-purple-400",  border: "border-purple-800"  },
  { label: "Health",        icon: "💊", bg: "bg-red-500/10",      text: "text-red-400",     border: "border-red-800"     },
  { label: "Shopping",      icon: "🛍️",  bg: "bg-pink-500/10",    text: "text-pink-400",    border: "border-pink-800"    },
  { label: "Utilities",     icon: "⚡", bg: "bg-teal-500/10",     text: "text-teal-400",    border: "border-teal-800"    },
  { label: "Other",         icon: "📋", bg: "bg-zinc-500/10",     text: "text-zinc-400",    border: "border-zinc-700"    },
];

export function getCategoryMeta(label: string): Category {
  return (
    CATEGORIES.find((c) => c.label.toLowerCase() === label.toLowerCase()) ?? {
      label,
      icon: "📋",
      bg: "bg-zinc-500/10",
      text: "text-zinc-400",
      border: "border-zinc-700",
    }
  );
}
