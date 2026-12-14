"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ICONS: Record<string, React.ReactNode> = {
  today: (
    <>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M8 2v4M16 2v4M3 10h18" />
    </>
  ),
  program: (
    <>
      <path d="M4 6h16M4 12h16M4 18h10" />
    </>
  ),
  progress: (
    <>
      <path d="M3 20h18" />
      <path d="M5 16l4-5 4 3 6-8" />
    </>
  ),
  review: (
    <>
      <path d="M12 3l1.9 4.6L19 8l-3.7 3.4L16.2 17 12 14.6 7.8 17l.9-5.6L5 8l5.1-.4z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
    </>
  ),
};

const LINKS = [
  { href: "/", label: "Today", icon: "today" },
  { href: "/program", label: "Program", icon: "program" },
  { href: "/progress", label: "Progress", icon: "progress" },
  { href: "/review", label: "Review", icon: "review" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

export default function Nav() {
  const path = usePathname();
  if (path === "/login") return null;
  const isActive = (href: string) => (href === "/" ? path === "/" || path.startsWith("/session") : path.startsWith(href));

  return (
    <>
      {/* Mobile bottom bar */}
      <nav
        className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t"
        style={{
          background: "rgba(14,14,15,0.92)",
          borderColor: "var(--border)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <div className="flex justify-around px-2 pt-2 pb-1.5">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl"
              style={{ color: isActive(l.href) ? "var(--accent)" : "var(--muted)" }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={isActive(l.href) ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
                {ICONS[l.icon]}
              </svg>
              <span className="text-[10px] font-semibold">{l.label}</span>
            </Link>
          ))}
        </div>
      </nav>

      {/* Desktop top bar */}
      <nav
        className="hidden md:flex items-center justify-between px-8 h-14 border-b sticky top-0 z-40"
        style={{ background: "rgba(14,14,15,0.9)", borderColor: "var(--border)", backdropFilter: "blur(20px)" }}
      >
        <Link href="/" className="flex items-center gap-2 font-bold">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center text-xs text-white" style={{ background: "var(--accent)" }}>
            S&C
          </span>
          Strength & Conditioning
        </Link>
        <div className="flex gap-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="px-3 py-1.5 rounded-lg text-sm font-semibold"
              style={isActive(l.href) ? { color: "var(--accent)", background: "rgba(249,115,22,0.12)" } : { color: "var(--muted)" }}
            >
              {l.label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
