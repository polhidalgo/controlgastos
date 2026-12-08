// Words that don't identify a shop: generic venue words, legal suffixes, states
// and payment-processor prefixes that banks add (e.g. "SQ *HILL STATION CAFE")
const GENERIC = new Set([
  "the", "and", "of", "cafe", "coffee", "restaurant", "bar", "kitchen", "shop", "store",
  "pty", "ltd", "co", "group", "australia", "au", "qld", "nsw", "vic", "sa", "wa", "tas", "nt", "act",
  "sq", "sp", "paypal", "pp", "eftpos", "visa", "mastercard", "purchase", "card",
]);

/** Name used when a payment arrives without a merchant. */
export const UNKNOWN_MERCHANT = "Apple Pay";

/** Distinctive words of a merchant name, in order. */
function tokens(name: string): string[] {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // accents
    .replace(/['’]/g, "") // McDonald's -> mcdonalds
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !GENERIC.has(t));
}

/**
 * True when two merchant names likely refer to the same shop, e.g.
 * "Hill Station Cafe & Restaurant" (Wallet) and "HILL STATION CAFE & SPRING HILL QLDAU" (bank).
 * Matches when the first distinctive word (usually the brand) is the same, or when they
 * share at least two distinctive words. Suburb words alone ("Spring Hill") don't match.
 * An unknown merchant matches anything (amount and time decide).
 */
export function sameMerchant(a: string, b: string): boolean {
  if (a === UNKNOWN_MERCHANT || b === UNKNOWN_MERCHANT) return true;
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length === 0 || tb.length === 0) return a.trim().toLowerCase() === b.trim().toLowerCase();
  if (ta[0] === tb[0]) return true;
  const setB = new Set(tb);
  return new Set(ta.filter((t) => setB.has(t))).size >= 2;
}
