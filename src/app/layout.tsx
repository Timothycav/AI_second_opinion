import type { Metadata } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-serif",
});

export const metadata: Metadata = {
  title: "AI Second Opinion",
  description:
    "Train health-professions students to evaluate AI-generated clinical recommendations.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${sourceSerif.variable}`}>
      <body className="min-h-screen bg-ink-50 text-ink-900 antialiased">
        <div className="edu-banner">
          Fictional cases for education only. Not for clinical use.
        </div>
        {children}
      </body>
    </html>
  );
}
