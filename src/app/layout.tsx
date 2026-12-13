import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Second Opinion",
  description:
    "Train health-professions students to evaluate AI-generated clinical recommendations.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <div className="border-b border-amber-300 bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          Fictional cases for education only. Not for clinical use.
        </div>
        {children}
      </body>
    </html>
  );
}
