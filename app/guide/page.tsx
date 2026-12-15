import { getSettings } from "@/lib/data";
import { getActiveProgram } from "@/lib/active-program";

import VideoLink from "@/app/components/VideoLink";
import StandardsList from "@/app/components/StandardsList";
import { standardResults } from "@/lib/program-format/standards";
import { Art, CheckItem, Chevron, PageHeader } from "@/app/components/ui";

export const dynamic = "force-dynamic";

export default async function GuidePage() {
  const [settings, program] = await Promise.all([getSettings(), getActiveProgram()]);
  const bw = settings.bodyweight;
  const def = program.def;
  const phases = def.phases;
  const rules = program.guide("Rules");
  const order = program.guide("Session order");
  const weightlifting = program.guide("Weightlifting");
  const condNotes = program.guide("Conditioning");
  const accessories = program.guide("Accessories").map((g) => g.text).join(" ");
  const matFit = program.guide("Mat fit").map((g) => g.text).join(" ");
  // The phase with the heaviest planned % of 1RM gets the "Heaviest" badge.
  const topPct = (p: (typeof phases)[number]) =>
    Math.max(0, ...program.exercises.filter((e) => e.week >= p.fromWeek && e.week <= p.toWeek && e.type === "Main" && e.pct).map((e) => e.pct!));
  const heaviestPct = Math.max(0, ...phases.map(topPct));
  const heaviest = heaviestPct > 0 ? phases.findIndex((p) => topPct(p) === heaviestPct) : -1;
  const by = def.standardsBy.trim();
  const typicalWeek = def.schedule.map((d) => {
    const sess = d.plan === "Session" && d.session ? program.session(d.session) : undefined;
    return {
      day: d.day,
      session: sess ? sess.name : d.plan === "Mat + optional conditioning" ? "Mat / optional conditioning" : d.plan,
      content: sess ? sess.focus : d.note || "—",
      duration: (sess ? sess.duration : d.duration) || "—",
    };
  });

  const MESO_ROWS = (
    [
      { label: "Goal", key: "goal" },
      { label: "Main lifts", key: "mainLifts" },
      { label: "Weightlifting", key: "weightlifting" },
      { label: "Plyometrics", key: "plyometrics" },
      { label: "Conditioning", key: "conditioning" },
    ] as const
  ).filter((r) => phases.some((p) => p[r.key]));
  const mesoArt = ["kettlebell", "plate_red", "coil_green"] as const;

  return (
    <div className="space-y-8">
      <PageHeader
        back={{ href: "/program", label: "Program" }}
        title="Guide"
        badge="📘 The rules"
        lead={def.description}
      />

      {/* Rules: FAQ-style accordion */}
      <section className="card p-5 md:p-10 grid md:grid-cols-[1fr_2fr] gap-6 md:gap-10">
        <div className="relative">
          <h2 className="h-display text-4xl md:text-5xl">Rules of the block</h2>
          <Art name="kettlebell" className="hidden md:block w-28 mt-8 animate-float" />
        </div>
        <div className="divide-y" style={{ borderColor: "var(--border)" }}>
          {rules.map((r, i) => (
            <details key={`${r.title}-${i}`} open={i === 0} className="group py-3.5" style={{ borderColor: "var(--border)" }}>
              <summary className="flex items-center justify-between gap-3 cursor-pointer list-none font-semibold">
                {r.title}
                <Chevron className="shrink-0 transition-transform duration-300 group-open:rotate-180" />
              </summary>
              <p className="text-sm mt-2 leading-relaxed animate-pop" style={{ color: "#3b3934" }}>{r.text}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Compare mesocycles: pricing comparison table */}
      {phases.length > 0 && (
      <section className="card p-4 md:p-8 overflow-hidden">
        <h2 className="h-display text-3xl md:text-4xl text-center mb-6">Compare mesocycles</h2>
        <div className="overflow-x-auto -mx-4 px-4 [scrollbar-width:thin]">
          <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="w-[22%]" />
                {phases.map((m, i) => (
                  <th key={m.name} className={`px-3 pb-4 align-bottom ${i === heaviest ? "rounded-t-2xl border-2 border-b-0 border-[var(--yellow)]" : ""}`} style={i === heaviest ? { background: "#fffdf0" } : undefined}>
                    {i === heaviest && <span className="badge-yellow -mt-3 mb-2">Heaviest</span>}
                    <Art name={mesoArt[i % mesoArt.length]} className="w-12 h-12 object-contain mx-auto" />
                    <p className="text-lg font-extrabold tracking-tight mt-1">{m.name.includes(" · ") ? m.name.split(" · ").slice(1).join(" · ") : m.name}</p>
                    <p className="text-xs font-bold" style={{ color: "var(--muted)" }}>
                      {m.name.includes(" · ") ? `${m.name.split(" · ")[0]} · ` : ""}weeks {m.fromWeek === m.toWeek ? m.fromWeek : `${m.fromWeek}–${m.toWeek}`}
                    </p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MESO_ROWS.map((row, ri) => (
                <tr key={row.key}>
                  <td className="py-4 pr-3 font-extrabold text-base align-top border-t" style={{ borderColor: "var(--border)" }}>{row.label}</td>
                  {phases.map((m, i) => (
                    <td
                      key={m.name}
                      className={`py-4 px-3 text-center align-top border-t ${i === heaviest ? "border-x-2 border-x-[var(--yellow)]" : ""} ${i === heaviest && ri === MESO_ROWS.length - 1 ? "border-b-2 border-b-[var(--yellow)] rounded-b-2xl" : ""}`}
                      style={{ borderTopColor: "var(--border)", ...(i === heaviest ? { background: "#fffdf0" } : {}), color: "#3b3934" }}
                    >
                      {m[row.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {accessories && <p className="text-xs mt-4" style={{ color: "var(--muted)" }}>{accessories}</p>}
      </section>
      )}

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <Section title="Typical week">
          <ul className="space-y-2.5">
            {typicalWeek.map((d) => (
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
          {matFit && <p className="text-xs mt-4" style={{ color: "var(--muted)" }}>{matFit}</p>}
        </Section>

        {order.length > 0 && (
        <Section title="Session order">
          <ol className="space-y-3">
            {order.map((s, i) => {
              const parts = s.title.split(" · ");
              const [n, name] = parts.length > 1 ? [parts[0], parts.slice(1).join(" · ")] : [String(i + 1), s.title];
              return (
                <li key={`${s.title}-${i}`} className="flex gap-3 text-sm">
                  <span className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center font-extrabold text-xs" style={{ background: "var(--yellow)" }}>{n}</span>
                  <span><b>{name}</b> <span style={{ color: "var(--muted)" }}>— {s.text}</span></span>
                </li>
              );
            })}
          </ol>
        </Section>
        )}
      </div>

      {def.standards.length > 0 && (
      <Section title={by ? `Strength standards (${by})` : "Strength standards"}>
        <p className="text-sm mb-4" style={{ color: "var(--muted)" }}>Goals to chase, not requirements. Bodyweight {bw ?? "?"} kg; your numbers come from the 1RMs in Settings, raised by your sets.</p>
        <StandardsList rows={standardResults(def.standards, def.lifts, settings.oneRms, bw)} />
      </Section>
      )}

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        {(def.protocols.length > 0 || condNotes.length > 0) && (
        <Section title="Conditioning protocols">
          <ul className="space-y-3">
            {def.protocols.map((p) => (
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
            {condNotes.map((n, i) => <CheckItem key={i} muted>{n.text}</CheckItem>)}
          </ul>
        </Section>
        )}

        {weightlifting.length > 0 && (
        <Section title="Weightlifting & extras">
          <ul className="space-y-3">
            {weightlifting.map((g, i) => (
              <li key={`${g.title}-${i}`} className="text-sm flex justify-between gap-2">
                <span>
                  <b>{g.title}</b> {g.text && <span style={{ color: "var(--muted)" }}>— {g.text}</span>}
                </span>
                {g.video && <VideoLink url={g.video} compact />}
              </li>
            ))}
          </ul>
        </Section>
        )}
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
