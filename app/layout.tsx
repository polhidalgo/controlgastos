import type { Metadata, Viewport } from "next";
import { Bagel_Fat_One, Inter_Tight } from "next/font/google";
import "./globals.css";
import Shell from "./components/Nav";

const ui = Inter_Tight({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const wordmark = Bagel_Fat_One({ subsets: ["latin"], weight: "400", variable: "--font-wordmark", display: "swap" });

export const metadata: Metadata = {
  title: "S&C Program",
  description: "8-week strength & conditioning program for wrestling and grappling",
  appleWebApp: { capable: true, title: "S&C", statusBarStyle: "default" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f5ef",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${wordmark.variable}`}>
      <body className="min-h-screen">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
