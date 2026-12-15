import { Art, Floater, Marquee, Wordmark } from "../components/ui";
import LoginForm from "./LoginForm";
import { getActiveProgram } from "@/lib/active-program";
import { currentProgramDefinition } from "@/lib/program-format/current";

/** "8-week block" and "Charles Allan Price's method · 8 weeks · 3 days" for the program in use. */
async function programLine(): Promise<{ badge: string; line: string }> {
  let def = currentProgramDefinition();
  try {
    def = (await getActiveProgram()).def;
  } catch {
    // The login page never fails on the database: fall back to the built-in program's wording.
  }
  const n = def.sessions.length;
  return {
    badge: `${def.weeks}-week block`,
    line: [def.method.trim(), `${def.weeks} weeks`, `${n} day${n === 1 ? "" : "s"}`].filter(Boolean).join(" · "),
  };
}

const WORDS = ["Wrestling", "Grappling", "Max strength", "Power", "Plyometrics", "Conditioning", "Weightlifting", "Recovery"];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ next }, info] = await Promise.all([searchParams, programLine()]);
  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-5 md:px-10 pb-4" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
        <Wordmark />
        <span className="badge-black text-sm">{info.badge}</span>
      </header>

      <main className="flex-1 px-3 md:px-10 pb-6">
        <section
          className="relative isolate overflow-hidden rounded-[2rem] border-2 min-h-[72vh] flex items-center justify-center text-center px-6 py-16"
          style={{ borderColor: "var(--ink)", background: "#fffde6" }}
        >
          <div className="grid-room" />
          <Floater name="kettlebell" size="clamp(80px,12vw,150px)" className="left-[5%] top-[8%]" rotate={-12} />
          <Floater name="coil" size="clamp(90px,14vw,190px)" className="left-[2%] bottom-[6%]" rotate={25} duration={7} delay={0.8} />
          <Floater name="sphere" size="clamp(56px,8vw,110px)" className="right-[12%] top-[9%]" duration={5} delay={0.4} />
          <Floater name="plate" size="clamp(90px,13vw,170px)" className="right-[3%] bottom-[8%]" rotate={-18} duration={8} />
          <Floater name="dumbbell" size="clamp(70px,9vw,120px)" className="hidden md:block left-[24%] bottom-[4%]" rotate={10} duration={6.5} delay={1.4} />

          <div className="w-full max-w-md space-y-6 animate-slide-up">
            <h1 className="h-display text-[2.9rem] md:text-7xl">Train for the mat, faster.</h1>
            <p className="lead">Strength & conditioning for wrestling and grappling. Enter your passcode.</p>
            <LoginForm next={next ?? "/"} />
          </div>
        </section>

        <div className="mt-3 rounded-2xl py-4 text-xl md:text-2xl font-extrabold tracking-tight" style={{ background: "var(--yellow)" }}>
          <Marquee items={WORDS.map((w) => <span key={w}>{w}</span>)} speed={26} />
        </div>

        <footer className="mt-3 rounded-[2rem] py-14 flex flex-col items-center gap-5 overflow-hidden" style={{ background: "var(--sidebar)" }}>
          <Art name="logo" className="w-[min(70vw,420px)] hover-wobble" alt="S&C" />
          <p className="text-sm font-semibold text-white/60">{info.line}</p>
        </footer>
      </main>
    </div>
  );
}
