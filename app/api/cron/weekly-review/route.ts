import { NextRequest, NextResponse } from "next/server";
import { getSettings, getWeekSessions } from "@/lib/data";
import { programWeek, todayISO } from "@/lib/dates";
import { getActiveProgram } from "@/lib/active-program";
import { generateWeeklyReview } from "@/lib/review";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called by the "weekly-review" schedule in vercel.json (Sundays 20:00 Brisbane).
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [settings, program] = await Promise.all([getSettings(), getActiveProgram()]);
  const week = programWeek(settings.startDate, todayISO());
  if (week < 1 || week > program.weeks) {
    return NextResponse.json({ skipped: `outside the program (week ${week})` });
  }
  const sessions = await getWeekSessions(week);
  if (sessions.length === 0) {
    return NextResponse.json({ skipped: `nothing logged in week ${week}` });
  }

  try {
    const review = await generateWeeklyReview(week, "schedule");
    console.log(`[cron] week ${week} reviewed with ${review.model}`);
    return NextResponse.json({ week, model: review.model });
  } catch (err) {
    console.error("[cron] review failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
