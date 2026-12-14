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
import { Art, CheckItem, Chevron, PageHeader } from "@/app/components/ui";

export const dynamic = "force-dynamic";

export default async function GuidePage() {
  const settings = await getSettings();
  const bw = settings.bodyweight;

  const MESO_ROWS: { label: string; key: "goal" | "mainLifts" | "weightlifting" | "plyo" | "conditioning" }[] = [
    { label: "Goal", key: "goal" },
    { label: "Main lifts", key: "mainLifts" },
    { label: "Weightlifting", key: "weightlifting" },
    { label: "Plyometrics", key: "plyo" },
    { label: "Conditioning", key: "conditioning" },
  ];
  const mesoArt = ["kettlebell", "plate_red", "coil_green"] as const;

  return (
    <div className="space-y-8">
      <PageHeader
        back={{ href: "/program", label: "Program" }}
        title="Guide"
        badge="📘 The rules"
        lead="Based on Charles Allan Price's method and the plyometrics study base."
      />

      {/* Rules: FAQ-style accordion */}
      <section className="card p-5 md:p-10 grid md:grid-cols-[1fr_2fr] gap-6 md:gap-10">
        <div className="relative">
          <h2 className="h-display text-4xl md:text-5xl">Rules of the block</h2>
          <Art name="kettlebell" className="hidden md:block w-28 mt-8 animate-float" />
        </div>
        <div className="divide-y" style={{ borderColor: "var(--border)" }}>
          {RULES.map((r, i) => (
            <details key={r.title} open={i === 0} className="group py-3.5" style={{ borderColor: "var(--border)" }}>
              <summary className="flex items-center justify-between gap-3 cursor-pointer list-none font-semibold">
                {r.title}
                <Chevron className="shrink-0 transition-transform duration-300 group-open:rotate-180" />
              </summary>
              <p className="text-sm mt-2 leading-relaxed animate-pop" style={{ color: "#3b3934" }}>{r.detail}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Compare mesocycles: pricing comparison table */}
      <section className="card p-4 md:p-8 overflow-hidden">
        <h2 className="h-display text-3xl md:text-4xl text-center mb-6">Compare mesocycles</h2>
        <div className="overflow-x-auto -mx-4 px-4 [scrollbar-width:thin]">
          <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="w-[22%]" />
                {MESOCYCLES.map((m, i) => (
                  <th key={m.name} className={`px-3 pb-4 align-bottom ${i === 1 ? "rounded-t-2xl border-2 border-b-0 border-[var(--yellow)]" : ""}`} style={i === 1 ? { background: "#fffdf0" } : undefined}>
                    {i === 1 && <span className="badge-yellow -mt-3 mb-2">Heaviest</span>}
                    <Art name={mesoArt[i]} className="w-12 h-12 object-contain mx-auto" />
                    <p className="text-lg font-extrabold tracking-tight mt-1">{m.name.split(" · ")[1]}</p>
                    <p className="text-xs font-bold" style={{ color: "var(--muted)" }}>{m.name.split(" · ")[0]} · weeks {m.weeks}</p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MESO_ROWS.map((row, ri) => (
                <tr key={row.key}>
                  <td className="py-4 pr-3 font-extrabold text-base align-top border-t" style={{ borderColor: "var(--border)" }}>{row.label}</td>
                  {MESOCYCLES.map((m, i) => (
                    <td
                      key={m.name}
                      className={`py-4 px-3 text-center align-top border-t ${i === 1 ? "border-x-2 border-x-[var(--yellow)]" : ""} ${i === 1 && ri === MESO_ROWS.length - 1 ? "border-b-2 border-b-[var(--yellow)] rounded-b-2xl" : ""}`}
                      style={{ borderTopColor: "var(--border)", ...(i === 1 ? { background: "#fffdf0" } : {}), color: "#3b3934" }}
                    >
                      {m[row.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs mt-4" style={{ color: "var(--muted)" }}>{ACCESSORY_DOSE}</p>
      </section>

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <Section title="Typical week">
          <ul className="space-y-2.5">
            {WEEK_TEMPLATE.map((d) => (
              <li key={d.day} className="text-sm flex gap-3 items-start">
                <span className="w-12 shrink-0 pill !px-0 !py-0.5 justify-center text-xs">{d.day}</span>
                <span>
                  <b>{d.session}</b>
                  {d.content !== "—" && <span style={{ color: "var(--muted)" }}> · {d.content}</span>}
                  {d.duration !== "—" && <span style={{ color: "var(--muted)" }}> · {d.duration}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs mt-4" style={{ color: "var(--muted)" }}>{MAT_FIT}</p>
        </Section>

        <Section title="Session order">
          <ol className="space-y-3">
            {SESSION_ORDER.map((s) => {
              const [n, name] = s.step.split(" · ");
              return (
                <li key={s.step} className="flex gap-3 text-sm">
                  <span className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center font-extrabold text-xs" style={{ background: "var(--yellow)" }}>{n}</span>
                  <span><b>{name}</b> <span style={{ color: "var(--muted)" }}>— {s.what}</span></span>
                </li>
              );
            })}
          </ol>
        </Section>
      </div>

      <Section title="Strength standards (Charles)">
        <p className="text-sm mb-4" style={{ color: "var(--muted)" }}>Goals to chase, not requirements. Bodyweight {bw ?? "?"} kg.</p>
        <ul className="grid gap-4 md:grid-cols-2">
          {STANDARDS.map((s) => {
            const goal = bw ? Math.round(bw * s.factor * 2) / 2 : null;
            const mine = s.ref ? settings.oneRms[s.ref] : null;
            const pct = goal && mine ? Math.round((mine / goal) * 100) : null;
            return (
              <li key={s.label} className="text-sm well p-3.5">
                <div className="flex justify-between gap-2">
                  <span className="font-bold">{s.label}</span>
                  <span className="shrink-0" style={{ color: "var(--muted)" }}>
                    {s.target}
                    {goal ? ` = ${goal} kg` : ""}
                  </span>
                </div>
                {pct != null && (
                  <div className="mt-2 h-2.5 rounded-full overflow-hidden bg-white">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: pct >= 100 ? "var(--ink)" : "var(--yellow)" }} />
                  </div>
                )}
                {pct != null && <p className="text-xs mt-1 font-semibold" style={{ color: "var(--muted)" }}>Your 1RM {mine} kg · {pct}%</p>}
              </li>
            );
          })}
        </ul>
      </Section>

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <Section title="Conditioning protocols">
          <ul className="space-y-3">
            {PROTOCOLS.map((p) => (
              <li key={p.code} className="text-sm">
                <div className="flex justify-between items-center gap-2">
                  <b><span className="badge-black !text-xs !px-2 !py-0.5 mr-1.5">{p.code}</span>{p.name}</b>
                  <VideoLink url={p.video} compact />
                </div>
                <p className="mt-1" style={{ color: "var(--muted)" }}>{p.system} · {p.work} / {p.rest} · {p.sets} · {p.intensity}</p>
              </li>
            ))}
          </ul>
          <ul className="space-y-1.5 mt-4">
            {CONDITIONING_NOTES.map((n) => <CheckItem key={n} muted>{n}</CheckItem>)}
          </ul>
        </Section>

        <Section title="Weightlifting & extras">
          <ul className="space-y-3">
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
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-5 md:p-7">
      <h2 className="text-2xl font-extrabold tracking-tight mb-4">{title}</h2>
      {children}
    </section>
  );
}
