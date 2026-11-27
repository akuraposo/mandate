import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mandate — Autonomous AI trading agents inside cryptographic guardrails",
  description:
    "Autonomous AI trading agents for tokenized U.S. stocks & crypto — locked inside your cryptographic guardrails. Built on the True Markets Gateway.",
};

export const viewport: Viewport = {
  themeColor: "#090B10",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-obsidian text-ink antialiased">{children}</body>
    </html>
  );
}
