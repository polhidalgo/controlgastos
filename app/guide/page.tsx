import Link from "next/link";
import { getSettings } from "@/lib/data";
import {
  ACCESSORY_DOSE,
  CONDITIONING_NOTES,
  MAT_FIT,
  MESOCYCLES,
  PROTOCOLS,
  RULES,
  SESSION_ORDER,
  STANDARDS,
  WEEK_TEMPLATE,
  WEIGHTLIFTING_GUIDE,
} from "@/lib/program";
import VideoLink from "@/app/components/VideoLink";

export const dynamic = "force-dynamic";

export default async function GuidePage() {
  const settings = await getSettings();
  const bw = settings.bodyweight;

  return (
    <div className="space-y-4 animate-slide-up">
      <Link href="/program" className="text-sm" style={{ color: "var(--muted)" }}>← Program</Link>
      <div>
        <h1 className="text-2xl font-bold">Rules & guide</h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
          Based on Charles Allan Price's method and the plyometrics study base.
        </p>
      </div>

      <Section title="Rules">
        <ul className="space-y-2.5">
          {RULES.map((r) => (
            <li key={r.title} className="text-sm">
              <b>{r.title}.</b> <span style={{ color: "#d4d4d8" }}>{r.detail}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Typical week">
        <ul className="space-y-2">
          {WEEK_TEMPLATE.map((d) => (
            <li key={d.day} className="text-sm flex gap-3">
              <span className="w-9 shrink-0 font-semibold" style={{ color: "var(--muted)" }}>{d.day}</span>
              <span>
                <b>{d.session}</b>
                {d.content !== "—" && <span style={{ color: "var(--muted)" }}> · {d.content}</span>}
                {d.duration !== "—" && <span style={{ color: "var(--muted)" }}> · {d.duration}</span>}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs mt-3" style={{ color: "var(--muted)" }}>{MAT_FIT}</p>
      </Section>

      <Section title="Session order">
        <ul className="space-y-1.5 text-sm">
          {SESSION_ORDER.map((s) => (
            <li key={s.step}><b>{s.step}</b> <span style={{ color: "var(--muted)" }}>— {s.what}</span></li>
          ))}
        </ul>
      </Section>

      <Section title="Mesocycles">
        <div className="space-y-3">
          {MESOCYCLES.map((m) => (
            <div key={m.name} className="text-sm space-y-0.5">
              <p className="font-semibold" style={{ color: "var(--accent)" }}>{m.name} · weeks {m.weeks}</p>
              <p>{m.goal}</p>
              <p style={{ color: "var(--muted)" }}>Main lifts: {m.mainLifts}</p>
              <p style={{ color: "var(--muted)" }}>Weightlifting: {m.weightlifting}</p>
              <p style={{ color: "var(--muted)" }}>Plyometrics: {m.plyo}</p>
              <p style={{ color: "var(--muted)" }}>Conditioning: {m.conditioning}</p>
            </div>
          ))}
          <p className="text-xs" style={{ color: "var(--muted)" }}>{ACCESSORY_DOSE}</p>
        </div>
      </Section>

      <Section title="Strength standards (Charles)">
        <p className="text-xs mb-2" style={{ color: "var(--muted)" }}>Goals to chase, not requirements. Bodyweight {bw ?? "?"} kg.</p>
        <ul className="space-y-2">
          {STANDARDS.map((s) => {
            const goal = bw ? Math.round(bw * s.factor * 2) / 2 : null;
            const mine = s.ref ? settings.oneRms[s.ref] : null;
            const pct = goal && mine ? Math.round((mine / goal) * 100) : null;
            return (
              <li key={s.label} className="text-sm">
                <div className="flex justify-between">
                  <span>{s.label}</span>
                  <span style={{ color: "var(--muted)" }}>
                    {s.target}
                    {goal ? ` = ${goal} kg` : ""}
                  </span>
                </div>
                {pct != null && (
                  <div className="mt-1 h-1.5 rounded-full overflow-hidden" style={{ background: "var(--surface-2)" }}>
                    <div className="h-full" style={{ width: `${Math.min(100, pct)}%`, background: "var(--accent)" }} />
                  </div>
                )}
                {pct != null && <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>Your 1RM {mine} kg · {pct}%</p>}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Conditioning protocols">
        <ul className="space-y-2.5">
          {PROTOCOLS.map((p) => (
            <li key={p.code} className="text-sm">
              <div className="flex justify-between items-center">
                <b>{p.code} · {p.name}</b>
                <VideoLink url={p.video} compact />
              </div>
              <p style={{ color: "var(--muted)" }}>{p.system} · {p.work} / {p.rest} · {p.sets} · {p.intensity}</p>
            </li>
          ))}
        </ul>
        <ul className="text-xs space-y-1 mt-3" style={{ color: "var(--muted)" }}>
          {CONDITIONING_NOTES.map((n) => <li key={n}>• {n}</li>)}
        </ul>
      </Section>

      <Section title="Weightlifting & extras (Charles' library)">
        <ul className="space-y-2">
          {WEIGHTLIFTING_GUIDE.map((g) => (
            <li key={g.name} className="text-sm flex justify-between gap-2">
              <span>
                <b>{g.name}</b> <span style={{ color: "var(--muted)" }}>— {g.why}</span>
              </span>
              <VideoLink url={g.video} compact />
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h2 className="font-bold mb-3">{title}</h2>
      {children}
    </section>
  );
}
