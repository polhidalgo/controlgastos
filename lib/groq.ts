import Groq from "groq-sdk";

export const GROQ_MODEL = "qwen/qwen3.8-27b";

let client: Groq | null = null;

/** Lazily creates the Groq client so a missing key doesn't break module import. */
export function getGroq(): Groq {
  if (!client) client = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return client;
}

/** Qwen may prepend a <think> block; drop it before reading the answer. */
export function stripThink(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}
