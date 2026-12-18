import Groq from "groq-sdk";

/** Tried in order; GROQ_REVIEW_MODEL (optional env) goes first. */
export const REVIEW_MODELS = [process.env.GROQ_REVIEW_MODEL, "openai/gpt-oss-120b", "llama-3.3-70b-versatile"].filter(
  (m): m is string => !!m,
);

let client: Groq | null = null;

/** Lazily creates the Groq client so a missing key doesn't break module import. */
export function getGroq(): Groq {
  if (!client) client = new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 0 });
  return client;
}

/** Some models prepend a <think> block; drop it before reading the answer. */
export function stripThink(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** Runs one chat completion, falling back to the next model on any error. */
export async function completeWithFallback(system: string, user: string, deadline: number): Promise<{ model: string; text: string }> {
  if (!process.env.GROQ_API_KEY) throw new Error("GROQ_API_KEY is not set");
  for (const model of new Set(REVIEW_MODELS)) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) break;
    try {
      const res = await getGroq().chat.completions.create(
        {
          model,
          temperature: 0.3,
          max_completion_tokens: 8000,
          ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: "medium" as const } : {}),
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        },
        { timeout: Math.min(16_000, remaining) },
      );
      const text = stripThink(res.choices[0]?.message?.content ?? "");
      if (text && res.choices[0]?.finish_reason !== "length" && Date.now() <= deadline) return { model, text };
    } catch {
      // Never log a provider payload, which may contain private workout data.
      console.warn(`[groq] ${model} unavailable`);
    }
  }
  throw new Error("Review provider unavailable or time budget exhausted.");
}
