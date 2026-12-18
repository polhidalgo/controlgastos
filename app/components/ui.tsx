import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

/* ─── 3D art ─────────────────────────────────────────────────────────────── */

export type ArtName =
  | "kettlebell"
  | "kettlebell_black"
  | "plate"
  | "plate_red"
  | "dumbbell"
  | "coil"
  | "coil_green"
  | "sphere"
  | "box"
  | "ring"
  | "medball"
  | "logo";

export function Art({ name, className = "", style, alt = "" }: { name: ArtName; className?: string; style?: CSSProperties; alt?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/art/${name}.webp`} alt={alt} draggable={false} className={`select-none ${className}`} style={style} />;
}

/** A floating 3D object (bobbing + slow rotation). */
export function Floater({
  name,
  className = "",
  size,
  rotate = 0,
  duration = 6,
  delay = 0,
}: {
  name: ArtName;
  className?: string;
  size: number | string;
  rotate?: number;
  duration?: number;
  delay?: number;
}) {
  return (
    <Art
      name={name}
      className={`absolute pointer-events-none animate-float drop-shadow-[0_20px_22px_rgba(0,0,0,0.22)] ${className}`}
      style={{ width: size, ["--r" as string]: `${rotate}deg`, ["--d" as string]: `${duration}s`, ["--delay" as string]: `${delay}s` }}
    />
  );
}

/* ─── Brand ──────────────────────────────────────────────────────────────── */

export function Wordmark({ className = "", tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={`inline-flex items-start gap-1 ${className}`} style={{ color: tone === "light" ? "#fff" : "var(--ink)" }}>
      <span className="wordmark text-[2.35rem] tracking-tight" style={{ transform: "rotate(-3deg)", display: "inline-block" }}>
        S&amp;C
      </span>
      <span className="text-[10px] font-bold mt-1 opacity-70 leading-none">program</span>
    </span>
  );
}

/* ─── Page header: huge title + black badge + lead ──────────────────────── */

export function PageHeader({
  title,
  badge,
  lead,
  back,
  right,
}: {
  title: ReactNode;
  badge?: ReactNode;
  lead?: ReactNode;
  back?: { href: string; label: string };
  right?: ReactNode;
}) {
  return (
    <header className="space-y-3 animate-slide-up">
      {back && (
        <Link href={back.href} className="inline-flex items-center gap-1 text-sm font-bold hover:gap-2 transition-all" style={{ color: "var(--muted)" }}>
          <Arrow dir="left" /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1
            className={
              // Long titles (an imported program's name) at a size that doesn't fill the screen.
              typeof title === "string" && title.length > 22 ? "h-display text-[1.9rem] md:text-[3rem] leading-[1.05]" : "h-display text-[2.6rem] md:text-[4.2rem]"
            }
          >
            {title}
          </h1>
          {badge && <span className="badge-black text-lg md:text-[1.9rem] md:py-1.5 md:px-3.5 md:rounded-xl">{badge}</span>}
        </div>
        {right}
      </div>
      {lead && <p className="lead max-w-3xl">{lead}</p>}
    </header>
  );
}

/* ─── Marquee band ───────────────────────────────────────────────────────── */

export function Marquee({ items, className = "", speed = 30 }: { items: ReactNode[]; className?: string; speed?: number }) {
  const row = (
    <div className="flex items-center shrink-0">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-6 px-6 whitespace-nowrap">
          {it}
          <span aria-hidden className="w-2 h-2 rounded-full bg-current opacity-40" />
        </span>
      ))}
    </div>
  );
  return (
    <div className={`marquee-wrap overflow-hidden ${className}`} aria-hidden>
      <div className="marquee" style={{ ["--speed" as string]: `${speed}s` }}>
        {row}
        {row}
      </div>
    </div>
  );
}

/* ─── Small bits ─────────────────────────────────────────────────────────── */

export function Arrow({ dir = "right", size = 14 }: { dir?: "right" | "left" | "down"; size?: number }) {
  const rot = dir === "left" ? 180 : dir === "down" ? 90 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${rot}deg)` }}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export function Chevron({ className = "" }: { className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function CheckIcon({ size = 12, strokeWidth = 3.2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** "✓ item" row used in the plan-style lists. */
export function CheckItem({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return (
    <li className="flex items-start gap-2 text-sm leading-snug" style={muted ? { color: "var(--muted)" } : undefined}>
      <span className="check mt-[1px]">
        <CheckIcon size={9} />
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

export function Toast({ text }: { text: string }) {
  return (
    <div className="animate-pop inline-flex items-center gap-2 rounded-full pl-1.5 pr-4 py-1.5 text-sm font-bold" style={{ background: "var(--ink)", color: "#fff" }}>
      <span className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: "var(--yellow)", color: "var(--ink)" }}>
        <CheckIcon />
      </span>
      {text}
    </div>
  );
}

export function SectionTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="pt-4">
      <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">{children}</h2>
      {sub && <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>{sub}</p>}
    </div>
  );
}

/* ─── Poster palettes (template-card backgrounds) ───────────────────────── */

export const POSTERS = {
  lavender: { bg: "linear-gradient(160deg,#efe4ff 0%,#e3d3fb 100%)", fg: "#3a1f6e" },
  pink: { bg: "linear-gradient(160deg,#fbd3ee 0%,#ffd9c7 100%)", fg: "#5b1840" },
  maroon: { bg: "linear-gradient(160deg,#8a1f3d 0%,#6d1430 100%)", fg: "#ffe9ef" },
  aqua: { bg: "linear-gradient(90deg,#141414 0 56%,#c6eeee 56% 100%)", fg: "#ffffff" },
  teal: { bg: "linear-gradient(160deg,#127a5c 0%,#0d5c46 100%)", fg: "#eafff6" },
  cream: { bg: "linear-gradient(160deg,#f4ecdf 0%,#efe2cc 100%)", fg: "#8a2a20" },
  yellow: { bg: "linear-gradient(160deg,#f6ec4f 0%,#f2e52e 100%)", fg: "#1e1e1e" },
  ink: { bg: "linear-gradient(160deg,#2a2a2a 0%,#151515 100%)", fg: "#ffffff" },
  sky: { bg: "linear-gradient(160deg,#dce9ff 0%,#c4d9ff 100%)", fg: "#10306f" },
  grey: { bg: "linear-gradient(160deg,#ececec 0%,#dcdcdc 100%)", fg: "#1e1e1e" },
} as const;
export type PosterTone = keyof typeof POSTERS;

/** Each training day keeps the same poster everywhere in the app. */
export const DAY_STYLE: Record<"A" | "B" | "C" | "COND" | "MAT" | "REST" | "REVIEW", { tone: PosterTone; art: ArtName }> = {
  A: { tone: "lavender", art: "kettlebell" },
  B: { tone: "maroon", art: "plate" },
  C: { tone: "aqua", art: "dumbbell" },
  COND: { tone: "pink", art: "coil" },
  MAT: { tone: "ink", art: "medball" },
  REST: { tone: "grey", art: "sphere" },
  REVIEW: { tone: "yellow", art: "ring" },
};

const SESSION_STYLES: { tone: PosterTone; art: ArtName }[] = [DAY_STYLE.A, DAY_STYLE.B, DAY_STYLE.C, { tone: "yellow", art: "ring" }, { tone: "pink", art: "sphere" }, { tone: "grey", art: "box" }];

/** Look of a strength session: A, B and C keep theirs; other codes take one by their position in the week. */
export function sessionStyle(code: string, index: number): { tone: PosterTone; art: ArtName } {
  if (code === "A" || code === "B" || code === "C") return DAY_STYLE[code];
  return SESSION_STYLES[((index % SESSION_STYLES.length) + SESSION_STYLES.length) % SESSION_STYLES.length];
}

/** Coloured poster block with a big title, a tag and a 3D object. */
export function Poster({
  tone,
  art,
  tag,
  tagTone = "red",
  eyebrow,
  title,
  sub,
  height = 210,
  artSize = 150,
  artClass = "-right-3 -bottom-4",
  className = "",
}: {
  tone: PosterTone;
  art: ArtName;
  tag?: ReactNode;
  tagTone?: "red" | "ink" | "yellow";
  eyebrow?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  height?: number;
  artSize?: number;
  artClass?: string;
  className?: string;
}) {
  const p = POSTERS[tone];
  const tagStyle =
    tagTone === "red" ? undefined : tagTone === "ink" ? { background: "var(--ink)" } : { background: "var(--yellow)", color: "var(--ink)" };
  return (
    <div className={`poster ${className}`} style={{ background: p.bg, color: p.fg, minHeight: height }}>
      {tone === "aqua" && <span className="absolute left-[56%] top-0 bottom-0 w-px bg-white/30" />}
      <div className="relative z-10 p-5 flex flex-col h-full" style={{ minHeight: height, paddingRight: Math.round(artSize * 0.55) }}>
        {eyebrow && <p className="text-xs font-bold opacity-75 uppercase tracking-wider">{eyebrow}</p>}
        <p className="h-display text-[2.6rem] mt-1" style={tone === "aqua" ? { color: "#fff" } : undefined}>
          {title}
        </p>
        {sub && (
          <p
            className="text-sm font-semibold mt-auto pt-6 opacity-85 max-w-[16rem] leading-snug"
            // The 3D object sits bottom-right, where the sub line is: keep the text clear of it. On the aqua
            // poster the white text also stays on the dark panel (left 56 %), where it can be read.
            style={{
              ...(tone === "aqua"
                ? // The object sits on the light panel. % here is of the padded content box, so convert:
                  // text ends 8 px before the panel edge (56 % of the card).
                  { color: "#fff", maxWidth: `calc(56% + ${Math.round(0.56 * (20 + Math.round(artSize * 0.55)) - 28)}px)` }
                : { marginRight: Math.round(artSize * 0.45) }),
            }}
          >
            {sub}
          </p>
        )}
      </div>
      {tag && (
        <span className="badge-new absolute top-3.5 right-3.5 z-20" style={tagStyle}>
          {tag}
        </span>
      )}
      <Art name={art} className={`poster-art ${artClass}`} style={{ width: artSize }} />
    </div>
  );
}
