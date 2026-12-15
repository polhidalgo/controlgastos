import Groq from "groq-sdk";

/** Tried in order; GROQ_REVIEW_MODEL (optional env) goes first. */
export const REVIEW_MODELS = [process.env.GROQ_REVIEW_MODEL, "openai/gpt-oss-120b", "llama-3.3-70b-versatile"].filter(
  (m): m is string => !!m,
);

let client: Groq | null = null;

/** Lazily creates the Groq client so a missing key doesn't break module import. */
export function getGroq(): Groq {
  if (!client) client = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return client;
}

/** Some models prepend a <think> block; drop it before reading the answer. */
export function stripThink(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** Runs one chat completion, falling back to the next model on any error. */
export async function completeWithFallback(system: string, user: string): Promise<{ model: string; text: string }> {
  if (!process.env.GROQ_API_KEY) throw new Error("GROQ_API_KEY is not set");
  let lastError: unknown;
  for (const model of REVIEW_MODELS) {
    try {
      const res = await getGroq().chat.completions.create({
        model,
        temperature: 0.4,
        max_completion_tokens: 8000,
        ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: "medium" as const } : {}),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      });
      const text = stripThink(res.choices[0]?.message?.content ?? "");
      if (text) return { model, text };
      lastError = new Error(`${model} returned an empty answer`);
    } catch (err) {
      console.error(`[groq] ${model} failed:`, err instanceof Error ? err.message : err);
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All Groq models failed");
}
