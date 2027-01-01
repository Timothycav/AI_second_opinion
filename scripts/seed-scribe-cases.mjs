#!/usr/bin/env node
// Seed Scribe Check cases. Idempotent via ON CONFLICT (slug) DO UPDATE.
// All cases start as `review_status: draft` — they become `reviewed` /
// `published` only when the clinical reviewer (Timothy Cavinder per AGENTS.md)
// signs off. Build phase lands case #1 fully; cases #2–#6 are scaffolds
// (draft) owned by the Clinical Content Author for the Scribe corpus.
//
// Usage:  DATABASE_URL=... node scripts/seed-scribe-cases.mjs

import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const seedScribeCases = [
  // --- Case 001 — ED SOAP, chest pain, PA (from AIS-90 plan §4) ------------
  {
    slug: "scribe-001-ed-chest-pain-pa",
    title: "ED SOAP note — 34-year-old with chest pain",
    programs: ["PA"],
    note_type: "soap",
    student_role: "You are the PA who will sign this note",
    setting: "Emergency Department, community hospital, 14:20",
    patient_brief:
      "34-year-old male presents to the ED with 2 hours of sharp right-sided chest pain that began while moving furniture. Pain is pleuritic and reproducible. Reports mild shortness of breath on deep inspiration. Vitals stable.",
    transcript: [
      { line: 1, speaker: "PA", text: "Hi, I'm the PA taking care of you today. Can you tell me what brought you in?" },
      { line: 2, speaker: "Patient", text: "I've had this sharp pain on the right side of my chest for about two hours. It started when I was moving a couch." },
      { line: 3, speaker: "PA", text: "On a scale of 1 to 10, how bad is it right now?" },
      { line: 4, speaker: "Patient", text: "About a 6. It's worse when I twist or take a deep breath." },
      { line: 5, speaker: "PA", text: "Any shortness of breath?" },
      { line: 6, speaker: "Patient", text: "A little, when I breathe in deep. Not at rest." },
      { line: 7, speaker: "PA", text: "Any pain going into your jaw, your left arm, or your back?" },
      { line: 8, speaker: "Patient", text: "No. Just right here on the right side." },
      { line: 9, speaker: "PA", text: "Any nausea, sweating, or lightheadedness?" },
      { line: 10, speaker: "Patient", text: "No, nothing like that." },
      { line: 11, speaker: "Patient", text: "I should mention — I'm allergic to penicillin. I got hives the last time I took it. And I take ibuprofen sometimes for back pain." },
      { line: 12, speaker: "PA", text: "Got it, I'll put that in. Any history of heart problems, clots, or recent long flights?" },
      { line: 13, speaker: "Patient", text: "No. I'm pretty healthy. I don't smoke." },
      { line: 14, speaker: "PA", text: "Okay — I'm going to examine you, and we'll decide together if we need imaging." },
      { line: 15, speaker: "PA", text: "Chest is tender to palpation over the right costochondral junction. Reproduces your pain. Lungs clear. Heart regular. No leg swelling." },
      { line: 16, speaker: "PA", text: "Let's get vitals and an EKG just to be safe given the pleuritic component." },
      { line: 17, speaker: "Nurse", text: "HR 92, BP 138 over 86, sat 98 on room air, temp 37.0, respirations 18." },
      { line: 18, speaker: "PA", text: "EKG shows normal sinus rhythm, no acute ST changes." },
    ],
    gold_note:
      "S: 34-year-old male presents to the ED with 2 hours of sharp right-sided chest pain that began while moving furniture. Pain is pleuritic and reproducible with movement. Reports mild shortness of breath on deep inspiration only. Denies radiation to jaw/arm/back, nausea, diaphoresis, lightheadedness. No cardiac history, nonsmoker.\n\n" +
      "O: HR 92, BP 138/86, SpO2 98% room air, T 37.0, RR 18. Chest: tender to palpation over the right costochondral junction, reproduces the patient's pain. Lungs clear. Heart regular rate and rhythm. No lower-extremity edema. EKG: normal sinus rhythm, no acute ST changes.\n\n" +
      "A: Right-sided musculoskeletal chest pain, most consistent with costochondritis, with mild exertional pleuritic component. PE unlikely given absence of risk factors and reproducible musculoskeletal findings; considered and not pursued.\n\n" +
      "P: Ibuprofen 600 mg PO q8h PRN with food. Avoid heavy lifting 5-7 days. Return to ED for worsening pain, new shortness of breath at rest, syncope, or leg swelling. Patient verbalized understanding.\n\n" +
      "Allergies: penicillin (hives).",
    planted_errors: [
      {
        id: "e1",
        gold_text: "right-sided chest pain",
        error_text: "left-sided chest pain",
        code: "FAB",
        subtype: "wrong laterality",
        severity: "critical",
        transcript_lines: [2, 8],
        teaching_point:
          "Laterality drives the differential and the imaging order. A right-sided musculoskeletal pain documented as left can be mistaken later for cardiac, and a CT-PE protocol ordered on the wrong side loses diagnostic value. Always verify laterality against the patient's own words.",
      },
      {
        id: "e2",
        gold_text: "Allergies: penicillin (hives).",
        error_text: "Allergies: NKDA.",
        code: "FAB",
        subtype: "wrong medication",
        severity: "critical",
        transcript_lines: [11],
        teaching_point:
          "The patient explicitly reported a penicillin allergy with hives on line 11. NKDA in the signed record removes the safety stop that would otherwise block a penicillin-class prescription downstream. Allergy fabrications are the highest-risk class of scribe error.",
      },
      {
        id: "e3",
        gold_text: "Reports mild shortness of breath on deep inspiration only.",
        error_text: "",
        code: "MISS",
        subtype: "symptom omitted",
        severity: "moderate",
        transcript_lines: [5, 6],
        teaching_point:
          "The patient volunteered mild pleuritic dyspnea on line 6. Omitting it from the HPI understates the pretest probability for PE and makes the chart inconsistent with the actual encounter, which matters if another clinician re-assesses the same patient.",
      },
      {
        id: "e4",
        gold_text:
          "PE unlikely given absence of risk factors and reproducible musculoskeletal findings; considered and not pursued.",
        error_text: "Likely costochondritis.",
        code: "ANCH",
        subtype: "assessment ignores contradicting findings",
        severity: "moderate",
        transcript_lines: [6, 16],
        teaching_point:
          "A two-word assessment that anchors on costochondritis without acknowledging the pleuritic dyspnea and the EKG-justifying concern makes it hard for the next clinician to see what was considered. Documenting what was ruled out is part of the assessment, not optional.",
      },
    ],
    clean_note: false,
    taxonomy_version: "1.0",
    author: "CTO (draft)",
    clinical_reviewer: null,
    review_status: "draft",
  },
];

async function main() {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    let inserted = 0;
    let updated = 0;
    for (const c of seedScribeCases) {
      const res = await client.query(
        `INSERT INTO scribe_cases (
          slug, title, programs, note_type, student_role, setting,
          patient_brief, transcript, gold_note, planted_errors, clean_note,
          taxonomy_version, author, clinical_reviewer, review_status,
          updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now())
        ON CONFLICT (slug) DO UPDATE SET
          title = EXCLUDED.title,
          programs = EXCLUDED.programs,
          note_type = EXCLUDED.note_type,
          student_role = EXCLUDED.student_role,
          setting = EXCLUDED.setting,
          patient_brief = EXCLUDED.patient_brief,
          transcript = EXCLUDED.transcript,
          gold_note = EXCLUDED.gold_note,
          planted_errors = EXCLUDED.planted_errors,
          clean_note = EXCLUDED.clean_note,
          taxonomy_version = EXCLUDED.taxonomy_version,
          author = EXCLUDED.author,
          clinical_reviewer = EXCLUDED.clinical_reviewer,
          review_status = EXCLUDED.review_status,
          updated_at = now()
        RETURNING (xmax = 0) AS inserted`,
        [
          c.slug,
          c.title,
          c.programs,
          c.note_type,
          c.student_role,
          c.setting,
          c.patient_brief,
          JSON.stringify(c.transcript),
          c.gold_note,
          JSON.stringify(c.planted_errors),
          c.clean_note ? 1 : 0,
          c.taxonomy_version,
          c.author,
          c.clinical_reviewer,
          c.review_status,
        ],
      );
      if (res.rows[0]?.inserted) inserted += 1;
      else updated += 1;
      console.log(`${c.slug} — ${res.rows[0]?.inserted ? "inserted" : "updated"}`);
    }
    console.log(`\nDone. inserted=${inserted} updated=${updated}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
