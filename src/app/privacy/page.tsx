import type { Metadata } from "next";

import { PublicFooter } from "@/app/_components/PublicFooter";

export const metadata: Metadata = {
  title: "Privacy Policy — AI Second Opinion",
  description:
    "How AI Second Opinion collects, uses, and protects student and faculty data.",
};

// v1 outline drafted by CMO; working document pending CEO and legal review.
const LAST_UPDATED = "December 17, 2026";

export default function PrivacyPage() {
  return (
    <>
      <main className="page page-md">
        <header className="mb-2">
          <h1 className="page-title">Privacy Policy</h1>
          <p className="page-subtitle italic">Last updated: {LAST_UPDATED}</p>
        </header>

        <div className="alert-info">
          This is a working document; we are a small team and will iterate as we
          grow. It reflects how AI Second Opinion operates today and is pending
          formal legal review.
        </div>

        <article className="prose-reading space-y-6">
          <section>
            <h2 className="section-title">Who we are</h2>
            <p>
              AI Second Opinion is operated by the AI Second Opinion team, a
              small group building an educational tool for health-professions
              students. Contact:{" "}
              <a
                className="font-medium text-brand-700 hover:text-brand-800"
                href="mailto:privacy@aisecondopinion.com"
              >
                privacy@aisecondopinion.com
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="section-title">What we collect</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Account data:</strong> email address, name, role
                (student / faculty), institution name (optional), course name
                (optional, faculty only).
              </li>
              <li>
                <strong>Usage data:</strong> case attempts, decisions (accept /
                modify / reject), justifications you write, chat messages you
                send to the in-case AI, data panels you open, references you
                view, timestamps for each action.
              </li>
              <li>
                <strong>Faculty data:</strong> course rosters you create, case
                sets you assign, dashboard views.
              </li>
              <li>
                <strong>Analytics data:</strong> pseudonymous page-view counts
                and referrers via our first-party analytics. No third-party
                trackers.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="section-title">How we use it</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                To operate the service (show you your cases, score your
                decisions, generate your debrief).
              </li>
              <li>To generate faculty dashboards aggregated per class.</li>
              <li>
                For de-identified research export (your student ID is
                de-identified before export).
              </li>
              <li>
                To send you service email (confirmations, magic-link sign-ins,
                waitlist updates). We will not send you marketing email you
                didn&apos;t ask for.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="section-title">Who sees what</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Students see only their own data.</li>
              <li>Faculty see only data for their own courses.</li>
              <li>We do not sell or rent data.</li>
              <li>
                We share data only with service providers strictly necessary to
                run the service: Vercel (hosting), Neon (database), Anthropic
                (LLM — we never send your name or email), Resend (email
                delivery).
              </li>
            </ul>
          </section>

          <section>
            <h2 className="section-title">FERPA</h2>
            <p>
              Student data is treated as an education record under FERPA.
              Student names and emails are <strong>never</strong> sent to the
              LLM; an attempt ID is used instead. Any future research export
              will be de-identified under standard FERPA practice; we are not
              exporting any data today. If your institution
              has specific FERPA requirements or a data-processing agreement
              request, contact us at{" "}
              <a
                className="font-medium text-brand-700 hover:text-brand-800"
                href="mailto:privacy@aisecondopinion.com"
              >
                privacy@aisecondopinion.com
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="section-title">Retention and deletion</h2>
            <p>
              We keep your account data while your account is active. You can
              request deletion at any time by emailing{" "}
              <a
                className="font-medium text-brand-700 hover:text-brand-800"
                href="mailto:privacy@aisecondopinion.com"
              >
                privacy@aisecondopinion.com
              </a>
              ; we will delete your account data within 30 days.
            </p>
          </section>

          <section>
            <h2 className="section-title">Security</h2>
            <p>
              All traffic is encrypted in transit (TLS). LLM API keys live only
              on our servers and are never exposed to the browser. The complete
              security posture is still being built out as we approach the
              Spring 2027 pilot; we will update this document as that work
              lands.
            </p>
          </section>

          <section>
            <h2 className="section-title">Your rights</h2>
            <p>
              You can request access to, correction of, or deletion of your
              data by emailing{" "}
              <a
                className="font-medium text-brand-700 hover:text-brand-800"
                href="mailto:privacy@aisecondopinion.com"
              >
                privacy@aisecondopinion.com
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="section-title">Changes</h2>
            <p>
              We will update this page as the service changes. Material changes
              will be announced by email to active account holders.
            </p>
          </section>

          <section>
            <h2 className="section-title">Contact</h2>
            <p>
              <a
                className="font-medium text-brand-700 hover:text-brand-800"
                href="mailto:privacy@aisecondopinion.com"
              >
                privacy@aisecondopinion.com
              </a>
            </p>
          </section>
        </article>
      </main>
      <PublicFooter />
    </>
  );
}
