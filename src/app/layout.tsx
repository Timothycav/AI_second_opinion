import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";

import "./globals.css";
import { Analytics } from "./_components/Analytics";
import { VercelAnalytics } from "./_components/VercelAnalytics";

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

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.AUTH_URL ||
  "https://www.myai2ndopinion.com";

const defaultDescription =
  "Train health-professions students to evaluate AI-generated clinical recommendations. Calibrated AI trust, measured.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "AI Second Opinion",
    template: "%s · AI Second Opinion",
  },
  description: defaultDescription,
  applicationName: "AI Second Opinion",
  openGraph: {
    type: "website",
    siteName: "AI Second Opinion",
    title: "AI Second Opinion",
    description: defaultDescription,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "AI Second Opinion",
    description: defaultDescription,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#4338ca",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${sourceSerif.variable}`}>
      <body className="min-h-screen bg-ink-50 text-ink-900 antialiased">
        <Analytics />
        <VercelAnalytics />
        <div className="edu-banner">
          Fictional cases for education only. Not for clinical use.
        </div>
        {children}
      </body>
    </html>
  );
}
