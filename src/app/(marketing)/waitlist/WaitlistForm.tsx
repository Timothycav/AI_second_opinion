"use client";

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";

type Role = "faculty" | "student";

export function WaitlistForm() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [role, setRole] = useState<Role>(
    (searchParams.get("role") as Role) === "student" ? "student" : "faculty",
  );
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [courseName, setCourseName] = useState("");
  const [interestNotes, setInterestNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep role in sync with query param changes
  useEffect(() => {
    const r = searchParams.get("role");
    if (r === "faculty" || r === "student") setRole(r);
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    // UTM params from the current URL (the server reads the cookie as fallback).
    const utmKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
    const utm: Record<string, string> = {};
    for (const key of utmKeys) {
      const val = searchParams.get(key);
      if (val) utm[key] = val;
    }

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          email,
          name,
          institution: institution || undefined,
          courseName: role === "faculty" ? courseName || undefined : undefined,
          interestNotes: interestNotes || undefined,
          ...utm,
        }),
      });

      if (res.ok) {
        router.push(`/waitlist/thanks?email=${encodeURIComponent(email)}`);
        return;
      }

      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      {/* Role */}
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink-700">
          I am a <span className="text-red-500">*</span>
        </legend>
        <div className="flex gap-4">
          {(["faculty", "student"] as Role[]).map((r) => (
            <label
              key={r}
              className="flex cursor-pointer items-center gap-2 text-sm"
            >
              <input
                type="radio"
                name="role"
                value={r}
                checked={role === r}
                onChange={() => setRole(r)}
                className="accent-brand-600"
              />
              {r.charAt(0).toUpperCase() + r.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>

      {/* Email */}
      <div className="flex flex-col gap-1">
        <label htmlFor="email" className="text-sm font-medium text-ink-700">
          Email <span className="text-red-500">*</span>
        </label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          pattern="^[^@]+@[^@]+\.[^@]+$"
          placeholder="you@university.edu"
          className="input"
        />
        <p className="text-xs text-ink-500">
          A .edu address is required; this is where we&apos;ll send updates.
        </p>
      </div>

      {/* Name */}
      <div className="flex flex-col gap-1">
        <label htmlFor="name" className="text-sm font-medium text-ink-700">
          Name <span className="text-red-500">*</span>
        </label>
        <input
          id="name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          placeholder="Your name"
          className="input"
        />
      </div>

      {/* Institution */}
      <div className="flex flex-col gap-1">
        <label htmlFor="institution" className="text-sm font-medium text-ink-700">
          Institution
        </label>
        <input
          id="institution"
          type="text"
          value={institution}
          onChange={(e) => setInstitution(e.target.value)}
          placeholder="University or college name"
          className="input"
        />
      </div>

      {/* Course name — faculty only */}
      {role === "faculty" && (
        <div className="flex flex-col gap-1">
          <label htmlFor="courseName" className="text-sm font-medium text-ink-700">
            Course name
          </label>
          <input
            id="courseName"
            type="text"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            placeholder="e.g. NURS 420 — Clinical Informatics"
            className="input"
          />
        </div>
      )}

      {/* Interest notes */}
      <div className="flex flex-col gap-1">
        <label htmlFor="interestNotes" className="text-sm font-medium text-ink-700">
          Anything you&apos;d like us to know?
        </label>
        <textarea
          id="interestNotes"
          value={interestNotes}
          onChange={(e) => setInterestNotes(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder="Tell us about your program, course, or what you're hoping to get out of AI Second Opinion."
          className="input resize-none"
        />
        <p className="text-right text-xs text-ink-400">
          {interestNotes.length}/500
        </p>
      </div>

      {error && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div>
        <button
          type="submit"
          disabled={submitting}
          className="btn btn-primary"
        >
          {submitting ? "Joining…" : "Join the waitlist"}
        </button>
      </div>
    </form>
  );
}
