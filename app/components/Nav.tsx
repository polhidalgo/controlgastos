"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Art, Wordmark } from "./ui";
import SyncNotice from "./SyncNotice";
import OfflineSetup from "./OfflineSetup";

const ICONS: Record<string, React.ReactNode> = {
  today: (
    <>
      <rect x="3" y="4" width="18" height="17" rx="2.5" />
      <path d="M3 10h18M9 10v11" />
    </>
  ),
  program: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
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
  guide: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
      <path d="M4 19V5M8 7h7" />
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
  { href: "/guide", label: "Guide", icon: "guide", desktopOnly: true },
  { href: "/settings", label: "Settings", icon: "settings" },
];

function Icon({ name, bold }: { name: string; bold?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={bold ? 2.3 : 1.9} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </svg>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (path === "/login") return <>{children}</>;

  const isActive = (href: string) =>
    href === "/" ? path === "/" || path.startsWith("/session") || path.startsWith("/mat") : path.startsWith(href) || (href === "/program" && path.startsWith("/conditioning"));

  return (
    <>
      <OfflineSetup />
      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex fixed inset-y-0 left-0 z-40 w-[248px] flex-col px-6 pt-8 pb-7"
        style={{ background: "var(--sidebar)", color: "#fff" }}
      >
        <Link href="/" className="px-2 hover-wobble inline-block self-start">
          <Wordmark tone="light" />
        </Link>
        <nav className="mt-10 space-y-1">
          {LINKS.map((l) => {
            const active = isActive(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className="group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[1.05rem] font-bold transition-colors"
                style={{ color: active ? "#fff" : "rgba(255,255,255,0.72)", background: active ? "rgba(255,255,255,0.08)" : undefined }}
              >
                <span className="transition-transform group-hover:-rotate-6 group-hover:scale-110">
                  <Icon name={l.icon} bold={active} />
                </span>
                {l.label}
                {active && <span className="ml-auto w-1.5 h-1.5 rounded-full" style={{ background: "var(--yellow)" }} />}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3">
          <Art name="kettlebell" className="w-20 mx-auto animate-float opacity-95" style={{ ["--r" as string]: "-8deg" }} />
          <Link href="/mat" className="btn w-full !py-2.5" style={{ border: "2px solid #fff", color: "#fff" }}>
            Log mat
          </Link>
          <Link href="/" className="btn btn-yellow w-full !py-2.5 text-[1.05rem]">
            Train today
          </Link>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div
        className="lg:hidden sticky top-0 z-40 flex items-center justify-between px-4 pb-2.5"
        style={{ paddingTop: "max(0.7rem, env(safe-area-inset-top))", background: "rgba(247,245,239,0.86)", backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)" }}
      >
        <Link href="/">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/guide" className="pill !py-1.5 !px-3.5 text-xs min-h-9" data-active={path.startsWith("/guide")}>
            Guide
          </Link>
          <Link href="/mat" className="btn btn-yellow btn-sm">
            + Mat
          </Link>
        </div>
      </div>

      <div className="lg:pl-[248px]">
        <main className="mx-auto max-w-6xl px-4 pt-3 md:px-8 md:pt-6 lg:px-12 lg:pt-14"><SyncNotice />{children}</main>
        <div className="lg:hidden h-32" aria-hidden />
        <footer className="hidden lg:block mx-auto max-w-6xl px-12 pt-14 pb-10">
          <div className="rounded-[2rem] py-14 flex flex-col items-center gap-4 overflow-hidden" style={{ background: "var(--sidebar)" }}>
            <Art name="logo" alt="S&C" className="w-[min(60vw,340px)] hover-wobble" />
            <Link href="/" className="btn btn-yellow btn-sm">Train today</Link>
          </div>
        </footer>
      </div>

      {/* Mobile bottom bar */}
      <nav className="lg:hidden fixed inset-x-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-[560px] z-40 rounded-[1.6rem] shadow-2xl" style={{ bottom: "max(0.75rem, env(safe-area-inset-bottom))", background: "var(--sidebar)" }}>
        <div className="flex justify-between p-1.5">
          {LINKS.filter((l) => !l.desktopOnly).map((l) => {
            const active = isActive(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className="flex-1 flex flex-col items-center gap-0.5 rounded-[1.2rem] py-2 transition-all duration-300"
                style={active ? { background: "var(--yellow)", color: "var(--ink)" } : { color: "rgba(255,255,255,0.7)" }}
              >
                <Icon name={l.icon} bold={active} />
                <span className="text-[10px] font-bold">{l.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
