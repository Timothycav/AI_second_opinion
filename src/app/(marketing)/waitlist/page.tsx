import { Suspense } from "react";
import type { Metadata } from "next";
import { WaitlistForm } from "./WaitlistForm";

export const metadata: Metadata = {
  title: "Join the Waitlist — AI Second Opinion",
  description:
    "Get early access to AI Second Opinion for nursing, PA, and public-health programs.",
  robots: { index: true, follow: true },
};

export default function WaitlistPage() {
  return (
    <main className="page page-md">
      <section className="flex flex-col gap-5 pt-6 sm:pt-10">
        <p className="eyebrow">Early access</p>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">
          Join the waitlist.
        </h1>
        <p className="prose-reading max-w-xl">
          We&apos;re running our first classroom pilot at a US nursing program
          in Spring 2027. Faculty previews open Summer 2027; student self-serve
          follows. Enter your .edu email and we&apos;ll reach out when access is
          ready.
        </p>
      </section>

      <div className="mt-8 max-w-lg">
        <Suspense>
          <WaitlistForm />
        </Suspense>
      </div>

      <p className="mt-10 text-xs text-ink-500">
        Fictional cases for education only. Not for clinical use.
      </p>
    </main>
  );
}
