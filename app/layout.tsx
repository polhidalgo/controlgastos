import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "./components/Nav";

export const metadata: Metadata = {
  title: "S&C Program",
  description: "8-week strength & conditioning program for wrestling and grappling",
  appleWebApp: { capable: true, title: "S&C", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0e0e0f",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <Nav />
        <main className="max-w-2xl mx-auto px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-32 md:pb-12 md:px-8 md:pt-6">
          {children}
        </main>
      </body>
    </html>
  );
}
