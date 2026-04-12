"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function BottomNav() {
  const path = usePathname();
  const active = (href: string) => path === href;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 pointer-events-none md:hidden">
      <div className="pointer-events-auto">
        <div
          className="mx-3 mb-3 rounded-2xl px-2 py-2 flex items-center justify-around border"
          style={{
            background: "rgba(26,26,26,0.96)",
            borderColor: "#2a2a2a",
            backdropFilter: "blur(24px)",
            WebkitBackdropFilter: "blur(24px)",
            boxShadow: "0 8px 40px rgba(0,0,0,0.5)",
          }}
        >
          <Link href="/" className={`flex flex-col items-center gap-0.5 px-4 py-1.5 rounded-xl transition-all ${active("/") ? "text-blue-400" : "text-zinc-600 hover:text-zinc-300"}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active("/") ? 2.5 : 1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9.5z"/>
              <path d="M9 21V12h6v9"/>
            </svg>
            <span className="text-[10px] font-semibold tracking-wide">Inicio</span>
          </Link>

          <Link href="/history" className={`flex flex-col items-center gap-0.5 px-4 py-1.5 rounded-xl transition-all ${active("/history") ? "text-blue-400" : "text-zinc-600 hover:text-zinc-300"}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active("/history") ? 2.5 : 1.8} strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9"/>
              <polyline points="12 7 12 12 15 15"/>
            </svg>
            <span className="text-[10px] font-semibold tracking-wide">Historial</span>
          </Link>

          <Link href="/add" className="flex flex-col items-center gap-0.5 -mt-5">
            <div className="w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-all active:scale-90 bg-blue-500 hover:bg-blue-600 shadow-blue-500/30">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </div>
            <span className={`text-[10px] font-semibold tracking-wide mt-0.5 ${active("/add") ? "text-blue-400" : "text-zinc-600"}`}>Anadir</span>
          </Link>

          <Link href="/stats" className={`flex flex-col items-center gap-0.5 px-4 py-1.5 rounded-xl transition-all ${active("/stats") ? "text-blue-400" : "text-zinc-600 hover:text-zinc-300"}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active("/stats") ? 2.5 : 1.8} strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="20" x2="18" y2="10"/>
              <line x1="12" y1="20" x2="12" y2="4"/>
              <line x1="6" y1="20" x2="6" y2="14"/>
            </svg>
            <span className="text-[10px] font-semibold tracking-wide">Stats</span>
          </Link>

          <Link href="/settings" className={`flex flex-col items-center gap-0.5 px-4 py-1.5 rounded-xl transition-all ${active("/settings") ? "text-blue-400" : "text-zinc-600 hover:text-zinc-300"}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active("/settings") ? 2.5 : 1.8} strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
            <span className="text-[10px] font-semibold tracking-wide">Ajustes</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
