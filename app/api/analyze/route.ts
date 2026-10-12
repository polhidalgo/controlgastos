import { NextRequest, NextResponse } from "next/server";
import Groq from "groq-sdk";

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const SYSTEM_PROMPT = `You are an expense receipt analyzer. 
Given an image of a receipt, invoice, payment screenshot or similar, extract:
- category: the type of expense (e.g. "Groceries", "Restaurant", "Transport", "Coffee", "Entertainment", "Health", "Shopping", "Utilities", "Other")
- price: the TOTAL amount paid as a number (no currency symbol). Use AUD.
- date: the date of the expense in "yyyy-MM-dd" format. If not visible, use today's date.

Respond ONLY with a valid JSON object like:
{"category": "Groceries", "price": 45.80, "date": "2026-04-12"}`;

export async function POST(req: NextRequest) {
  if (!process.env.GROQ_API_KEY) {
    return NextResponse.json({ error: "GROQ_API_KEY is not set" }, { status: 500 });
  }

  try {
    return await analyze(req);
  } catch (err) {
    console.error("[analyze]", err);
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function analyze(req: NextRequest) {
  const formData = await req.formData();
  const file = formData.get("image") as File | null;

  if (!file) {
    return NextResponse.json({ error: "No image provided" }, { status: 400 });
  }

  // Convert file to base64
  const bytes = await file.arrayBuffer();
  const base64 = Buffer.from(bytes).toString("base64");
  const mimeType = file.type || "image/jpeg";

  const response = await groq.chat.completions.create({
    model: "qwen/qwen3.8-27b",
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: SYSTEM_PROMPT },
          {
            type: "image_url",
            image_url: { url: `data:${mimeType};base64,${base64}` },
          },
        ],
      },
    ],
    max_tokens: 1024,
  });

  // Qwen may prepend a <think> block; drop it before looking for the JSON
  const text = (response.choices[0]?.message?.content ?? "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .trim();

  // Extract JSON even if the model adds extra text
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) {
    return NextResponse.json({ error: "Could not parse response from AI" }, { status: 500 });
  }

  const parsed = JSON.parse(match[0]);
  return NextResponse.json({
    category: parsed.category ?? "Other",
    price: Number(parsed.price ?? 0),
    date: parsed.date ?? new Date().toISOString().split("T")[0],
  });
}
