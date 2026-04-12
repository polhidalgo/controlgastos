import type { Metadata } from "next";
import "./globals.css";
import BottomNav from "./components/BottomNav";
import TopNav from "./components/TopNav";

export const metadata: Metadata = {
  title: "Control Gastos",
  description: "Registro semanal de gastos personales",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen" style={{ background: "#111111", color: "#f5f5f5" }}>
        <TopNav />
        <main className="max-w-2xl mx-auto px-4 pt-6 pb-28 md:pb-10 md:px-8">
          {children}
        </main>
        <BottomNav />
      </body>
    </html>
  );
}
