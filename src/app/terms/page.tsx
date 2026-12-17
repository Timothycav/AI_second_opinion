import type { Metadata } from "next";

import { PublicFooter } from "@/app/_components/PublicFooter";

export const metadata: Metadata = {
  title: "Terms of Service — AI Second Opinion",
  description:
    "Terms governing educational use of AI Second Opinion by students and faculty.",
};

// v1 outline drafted by CMO; working document pending CEO and legal review.
const LAST_UPDATED = "December 17, 2026";

export default function TermsPage() {
  return (
    <>
      <main className="page page-md">
        <header className="mb-2">
          <h1 className="page-title">Terms of Service</h1>
          <p className="page-subtitle italic">Last updated: {LAST_UPDATED}</p>
        </header>

        <div className="alert-info">
          This is a working document; we are a small team and will iterate as we
          grow. It reflects how AI Second Opinion operates today and is pending
          formal legal review.
        </div>

        <article className="prose-reading space-y-6">
          <section>
            <h2 className="section-title">Educational use only</h2>
            <p>
              AI Second Opinion is a training environment for health-professions
              students. Cases are <strong>fictional</strong> and intended for
              educational practice. The AI recommendations shown to you in
              cases are deliberately scripted for teaching — some are correct,
              some contain planted errors.{" "}
              <strong>
                Do not use anything in this service for real clinical decisions.
              </strong>{" "}
              This is not a clinical decision support tool.
            </p>
          </section>

          <section>
            <h2 className="section-title">Who can use the service</h2>
            <p>
              Accounts require a verified <code>.edu</code> email address. By
              creating an account, you confirm you are affiliated with an
              accredited educational institution.
            </p>
          </section>

          <section>
            <h2 className="section-title">Acceptable use</h2>
            <p>Don&apos;t attempt to:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Jailbreak or exfiltrate case keys, expert rationales, debrief
                content, or taxonomy tags from the in-case AI chat.
              </li>
              <li>Share your account credentials with another person.</li>
              <li>
                Use the service for real clinical decisions involving real
                patients.
              </li>
              <li>Scrape, bulk-download, or otherwise extract case content.</li>
            </ul>
          </section>

          <section>
            <h2 className="section-title">Content ownership</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Case content (briefs, data, scripted AI recommendations,
                rubrics, debriefs) is owned by us.
              </li>
              <li>
                Your justifications and chat messages are owned by you; we have
                a license to store, process, and use them to provide and
                improve the service (including aggregated, de-identified
                research analysis).
              </li>
              <li>
                If you are faculty authoring your own cases in the tool, you
                retain ownership of your authored content; we have a license
                to store and display it to your students.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="section-title">Disclaimer</h2>
            <p>
              The service is provided{" "}
              <strong>as-is for educational use</strong>. We make no warranty
              about the service&apos;s suitability for any clinical purpose.{" "}
              <strong>
                Nothing in the service constitutes medical advice.
              </strong>{" "}
              We are not a medical device.
            </p>
          </section>

          <section>
            <h2 className="section-title">Limitation of liability</h2>
            <p>
              To the maximum extent permitted by law, our aggregate liability
              arising from your use of the service is limited to amounts you
              paid us in the 12 months prior to the claim (which, during the
              free pilot, is zero).
            </p>
          </section>

          <section>
            <h2 className="section-title">Termination</h2>
            <p>
              We can suspend or terminate accounts that violate these terms.
              You can delete your account at any time by emailing{" "}
              <a
                className="font-medium text-brand-700 hover:text-brand-800"
                href="mailto:support@aisecondopinion.com"
              >
                support@aisecondopinion.com
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="section-title">Changes</h2>
            <p>We will update this page as the service changes.</p>
          </section>

          <section>
            <h2 className="section-title">Governing law</h2>
            <p>
              These terms are governed by the laws of the State of Delaware,
              United States, without regard to conflicts of law principles.
            </p>
          </section>

          <section>
            <h2 className="section-title">Contact</h2>
            <p>
              <a
                className="font-medium text-brand-700 hover:text-brand-800"
                href="mailto:support@aisecondopinion.com"
              >
                support@aisecondopinion.com
              </a>
            </p>
          </section>
        </article>
      </main>
      <PublicFooter />
    </>
  );
}
