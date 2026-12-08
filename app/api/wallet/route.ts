import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { createExpense } from "@/lib/actions";
import { CATEGORIES } from "@/lib/weeks";
import { getGroq, GROQ_MODEL, stripThink } from "@/lib/groq";
import { sameMerchant, UNKNOWN_MERCHANT } from "@/lib/merchant";

/** "wallet" = iOS Wallet Transaction trigger, "bank" = bank app notification. */
type Source = "wallet" | "bank";

/**
 * Receives card payments from iOS Shortcuts automations.
 *
 * POST /api/wallet
 * Authorization: Bearer <WALLET_TOKEN>
 *
 * Wallet "Transaction" trigger (structured fields):
 *   { "merchant": "Woolworths", "amount": "A$45.80", "card": "ANZ Visa", "date": "2026-12-08" }
 *
 * Bank app "Notification" trigger (free text; merchant and amount are extracted):
 *   { "title": "CommBank", "body": "You spent $4.50 at HILL STATION CAFE ..." }
 *
 * Every response carries a `message` the shortcut can show as a notification.
 */
export async function POST(req: NextRequest) {
  // Logged with every response so each request can be traced in Vercel Logs (never logs the token)
  const log: Record<string, unknown> = {
    hasAuthHeader: req.headers.has("authorization"),
    userAgent: req.headers.get("user-agent"),
  };

  if (!process.env.WALLET_TOKEN) {
    return reply(500, { ok: false, message: "WALLET_TOKEN no configurado" }, log);
  }
  if (!isAuthorized(req.headers.get("authorization"))) {
    return reply(401, { ok: false, message: "Token incorrecto" }, log);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { ok: false, message: "JSON inválido" }, log);
  }
  log.input = {
    merchant: body.merchant, amount: body.amount, card: body.card, date: body.date,
    title: body.title, body: body.body, text: body.text,
  };

  let merchantRaw = body.merchant;
  let amountRaw = body.amount;
  let category: string | undefined;
  let source: Source = "wallet";

  // Bank notification: no structured amount, only text to read it from
  const notificationText = [body.title, body.body, body.text]
    .filter((v): v is string => typeof v === "string" && v.trim() !== "")
    .join(" — ");
  if (notificationText && (amountRaw === undefined || amountRaw === "")) {
    source = "bank";
    const parsed = await parseNotification(notificationText);
    log.parsed = parsed;
    if (!parsed.expense) {
      return reply(200, { ok: true, ignored: true, message: "Notificación ignorada: no es un gasto" }, log);
    }
    merchantRaw = parsed.merchant;
    amountRaw = parsed.amount;
    category = parsed.category;
  }

  const price = parseAmount(amountRaw);
  if (price === null) {
    return reply(422, { ok: false, message: `Importe no válido (${String(amountRaw ?? "")}): añádelo a mano` }, log);
  }

  const merchant = String(merchantRaw ?? "").trim() || UNKNOWN_MERCHANT;
  const date = isIsoDate(body.date) ? body.date : todayInBrisbane();
  log.source = source;

  try {
    const duplicate = await findDuplicate(merchant, price, source);
    if (duplicate) {
      log.duplicateOf = duplicate;
      return reply(200, { ok: true, duplicate: true, price, message: `Ya registrado: $${price.toFixed(2)} · ${duplicate.description}` }, log);
    }

    category ??= await categorizeMerchant(merchant);
    await createExpense({ category, price, date, description: merchant, entryType: source });

    return reply(200, { ok: true, category, price, message: `Registrado: $${price.toFixed(2)} · ${category}` }, log);
  } catch (err) {
    console.error("[wallet]", err);
    return reply(500, { ok: false, message: "Error al guardar: añádelo a mano" }, log);
  }
}

function reply(status: number, data: Record<string, unknown>, log: Record<string, unknown>) {
  console.log("[wallet]", JSON.stringify({ status, message: data.message, ...log }));
  return NextResponse.json(data, { status });
}

/** Constant-time comparison; hashing first makes both buffers the same length. */
function isAuthorized(header: string | null): boolean {
  const token = header?.replace(/^Bearer\s+/i, "") ?? "";
  const a = createHash("sha256").update(token).digest();
  const b = createHash("sha256").update(process.env.WALLET_TOKEN!).digest();
  return timingSafeEqual(a, b);
}

/**
 * Accepts a number or text like "A$1,234.50", "$45.80" or "12,50 A$".
 * The last "." or "," followed by 1–2 digits is the decimal separator.
 */
function parseAmount(raw: unknown): number | null {
  let n: number;
  if (typeof raw === "number") {
    n = raw;
  } else {
    let s = String(raw ?? "").replace(/[^\d.,-]/g, "");
    const lastSep = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
    if (lastSep !== -1 && s.length - lastSep - 1 <= 2) {
      s = s.slice(0, lastSep).replace(/[.,]/g, "") + "." + s.slice(lastSep + 1);
    } else {
      s = s.replace(/[.,]/g, "");
    }
    n = Number(s);
  }
  if (!Number.isFinite(n) || n <= 0 || n >= 10000) return null;
  return Math.round(n * 100) / 100;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Vercel runs in UTC; toISOString() would give yesterday before 10:00 in Brisbane. */
function todayInBrisbane(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane" }).format(new Date());
}

/** Same merchant, amount and date logged from Wallet in the last 2 minutes. */
/**
 * The same purchase can arrive twice: from the Wallet trigger and from the bank notification
 * (which may come minutes later and names the shop differently), or from both partners' phones.
 * A previous automatic expense counts as the same purchase when the amount is identical, the
 * merchant names match loosely, and it was saved within:
 *   - 30 minutes if it came from the other trigger
 *   - 2 minutes if it came from the same trigger (so two real identical purchases still count)
 */
async function findDuplicate(merchant: string, price: number, source: Source) {
  const rows = await db
    .select({
      id: expenses.id,
      description: expenses.description,
      source: expenses.entryType,
      sameSourceWindow: sql<boolean>`${expenses.createdAt} > now() - interval '2 minutes'`,
    })
    .from(expenses)
    .where(
      and(
        inArray(expenses.entryType, ["wallet", "bank"]),
        eq(expenses.price, price.toFixed(2)),
        sql`${expenses.createdAt} > now() - interval '30 minutes'`
      )
    );

  return rows.find(
    (r) => sameMerchant(r.description ?? "", merchant) && (r.source !== source || r.sameSourceWindow)
  );
}

/** Asks Groq for one of the app's categories; any failure or timeout falls back to "Other". */
async function categorizeMerchant(merchant: string): Promise<string> {
  if (!process.env.GROQ_API_KEY || merchant === UNKNOWN_MERCHANT) return "Other";

  const labels = CATEGORIES.map((c) => c.label);
  try {
    const response = await getGroq().chat.completions.create(
      {
        model: process.env.GROQ_TEXT_MODEL || GROQ_MODEL,
        messages: [
          {
            role: "user",
            content:
              `Classify this card payment merchant (Australia) into exactly one of these categories: ${labels.join(", ")}.\n` +
              `Merchant: "${merchant}"\n` +
              `Respond with only the category name.`,
          },
        ],
        temperature: 0,
        max_tokens: 512,
      },
      { timeout: 3000, maxRetries: 0 }
    );

    const answer = stripThink(response.choices[0]?.message?.content ?? "").toLowerCase();
    return labels.find((l) => answer === l.toLowerCase()) ?? labels.find((l) => answer.includes(l.toLowerCase())) ?? "Other";
  } catch (err) {
    console.error("[wallet] categorize", err);
    return "Other";
  }
}

type ParsedNotification = {
  expense: boolean;
  merchant?: string;
  amount?: number | string;
  category?: string;
  source: "ai" | "regex";
};

/**
 * Reads a bank push notification. Groq extracts merchant, amount, category and
 * whether it is money going out; if Groq is unavailable, a regex fallback is used.
 */
async function parseNotification(text: string): Promise<ParsedNotification> {
  const labels = CATEGORIES.map((c) => c.label);

  if (process.env.GROQ_API_KEY) {
    try {
      const response = await getGroq().chat.completions.create(
        {
          model: process.env.GROQ_TEXT_MODEL || GROQ_MODEL,
          messages: [
            {
              role: "user",
              content:
                `This is a push notification from an Australian bank app (CommBank).\n` +
                `Notification: """${text}"""\n\n` +
                `Return ONLY a JSON object: {"expense": boolean, "merchant": string|null, "amount": number|null, "category": string|null}\n` +
                `- expense: true only for a completed purchase or charge (money leaving the account). ` +
                `false for incoming money, refunds, declined transactions or anything that is not a transaction.\n` +
                `- merchant: short readable shop name, without suburb or state (e.g. "Hill Station Cafe").\n` +
                `- amount: the amount in dollars as a number (e.g. 4.5).\n` +
                `- category: exactly one of ${labels.join(", ")}.`,
            },
          ],
          temperature: 0,
          max_tokens: 768,
        },
        { timeout: 6000, maxRetries: 0 }
      );

      const answer = stripThink(response.choices[0]?.message?.content ?? "");
      const json = answer.match(/\{[\s\S]*\}/);
      if (json) {
        const data = JSON.parse(json[0]);
        const category = labels.find((l) => l.toLowerCase() === String(data.category ?? "").toLowerCase());
        return {
          expense: data.expense === true,
          merchant: typeof data.merchant === "string" ? data.merchant : undefined,
          amount: typeof data.amount === "number" || typeof data.amount === "string" ? data.amount : undefined,
          category: category ?? "Other",
          source: "ai",
        };
      }
    } catch (err) {
      console.error("[wallet] parseNotification", err);
    }
  }

  // Fallback: first dollar amount, merchant after " at ", skip obvious non-expenses
  const amount = text.match(/\$\s?([\d,]+(?:\.\d{1,2})?)/)?.[1];
  const notExpense = /(received|deposit|refund|declined|credited|incoming|paid you|sent you)/i.test(text);
  const merchant = text.match(/\bat\s+(.+?)(?:\.\s|\.$|\s—|$)/i)?.[1]?.trim();
  return { expense: Boolean(amount) && !notExpense, merchant, amount, source: "regex" };
}
