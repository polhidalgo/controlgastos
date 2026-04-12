"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Inicio" },
  { href: "/history", label: "Historial" },
  { href: "/stats", label: "Estadísticas" },
  { href: "/settings", label: "Ajustes" },
];

export default function TopNav() {
  const path = usePathname();

  return (
    <nav
      className="hidden md:flex items-center justify-between px-8 h-16 border-b sticky top-0 z-50"
      style={{
        background: "rgba(17,17,17,0.85)",
        borderColor: "#2a2a2a",
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
      }}
    >
      {/* Logo */}
      <Link href="/" className="flex items-center gap-2.5 group">
        <div className="w-8 h-8 rounded-xl bg-blue-500 flex items-center justify-center text-white font-bold text-sm shadow-lg shadow-blue-500/30">
          $
        </div>
        <span className="font-bold text-lg text-white">Control Gastos</span>
      </Link>

      {/* Nav links */}
      <div className="flex items-center gap-1">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              path === l.href
                ? "bg-blue-500/15 text-blue-400"
                : "text-zinc-500 hover:text-white hover:bg-white/5"
            }`}
          >
            {l.label}
          </Link>
        ))}
        <Link
          href="/add"
          className="ml-4 flex items-center gap-1.5 bg-blue-500 hover:bg-blue-600 active:scale-95 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-all shadow-lg shadow-blue-500/20"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
            <line x1="12" y1="5" x2="12" y2="19"/>
            <line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          Añadir
        </Link>
      </div>
    </nav>
  );
}
