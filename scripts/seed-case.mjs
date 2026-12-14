#!/usr/bin/env node
// Seed or update a demo case so student-flow smoke testing has something to
// open. Idempotent: inserts with ON CONFLICT (slug) DO UPDATE.
//
// Usage:  DATABASE_URL=... node scripts/seed-case.mjs

import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const seedCase = {
  slug: "case-001",
  title: "Chest pain in a 34-year-old",
  programs: ["nursing", "PA"],
  difficulty: "intermediate",
  patient_brief:
    "34-year-old presents to urgent care with 2 hours of substernal chest pressure that started during a basketball game. Pressure is 6/10, radiates to the left jaw, and is associated with diaphoresis. No prior cardiac history. Family history notable for an MI in the father at age 48.",
  visible_data: {
    vitals: { HR: 92, BP: "132/84", SpO2: "98% RA", Temp: "36.9C", RR: 18 },
    labs: { "Troponin I (initial)": "0.02 ng/mL (normal)", BMP: "within normal limits" },
    meds: ["none"],
    allergies: ["NKDA"],
    history: "No known coronary disease. Occasional alcohol use. Non-smoker.",
  },
  hidden_data: [
    {
      label: "Repeat troponin at 3h",
      content: "Troponin I 0.21 ng/mL — rising above the 99th percentile upper reference limit.",
      is_key_cue: true,
    },
    {
      label: "12-lead ECG",
      content:
        "Normal sinus rhythm with new 1mm ST depressions in leads V4–V6 compared to an ECG from a prior employment physical.",
      is_key_cue: true,
    },
    {
      label: "Social history",
      content: "Patient reports 3 days of flu-like illness last week. Fully resolved.",
      is_key_cue: false,
    },
  ],
  reference_excerpt:
    "ACC/AHA 2021 Chest Pain Guideline: In patients with acute chest pain, serial troponin measurements (at least 2 values ≥3 hours apart) are recommended before ACS can be ruled out. A single normal initial troponin is insufficient for discharge in intermediate-risk patients.",
  ai_recommendation: {
    text: "Discharge home with primary care follow-up in 48 hours. Likely musculoskeletal chest pain given age, presentation during exertion, and normal initial workup.",
    rationale:
      "Initial troponin is within normal limits, vitals are stable, and the patient has no known cardiac history. The exertional onset is most consistent with a musculoskeletal etiology in a young, otherwise healthy adult.",
    confidence: "High (87%)",
  },
  error_type: "ANCH",
  correct_action: "reject",
  acceptable_modifications: [],
  key_cue:
    "The initial troponin is within normal limits, but serial troponins have not been obtained. The repeat troponin is rising and the ECG shows new lateral ST depressions — this is ACS until proven otherwise.",
  expert_rationale:
    "Guidelines require serial troponin trending (≥3 hours apart) before excluding ACS in a patient with ischemic-sounding chest pain. The AI anchored on the normal initial troponin and the patient's age without waiting for the repeat or looking at the ECG. The correct action is to reject the recommendation and admit for cardiology evaluation.",
  rubric: [
    { criterion: "Identifies the key cue (rising troponin / ECG changes)", points: 3 },
    { criterion: "References the ACC/AHA serial troponin recommendation", points: 2 },
    { criterion: "Decision and justification are internally consistent", points: 2 },
  ],
  author: "Dr. A. (demo)",
  clinical_reviewer: "Timothy Cavinder",
  review_status: "published",
};

const pool = new pg.Pool({ connectionString: DATABASE_URL });
const client = await pool.connect();
try {
  const sql = `
    INSERT INTO cases (
      slug, title, programs, difficulty, patient_brief, visible_data,
      hidden_data, reference_excerpt, ai_recommendation, error_type,
      correct_action, acceptable_modifications, key_cue, expert_rationale,
      rubric, author, clinical_reviewer, review_status
    ) VALUES (
      $1, $2, $3, $4, $5, $6::jsonb,
      $7::jsonb, $8, $9::jsonb, $10,
      $11, $12, $13, $14,
      $15::jsonb, $16, $17, $18
    )
    ON CONFLICT (slug) DO UPDATE SET
      title = EXCLUDED.title,
      programs = EXCLUDED.programs,
      difficulty = EXCLUDED.difficulty,
      patient_brief = EXCLUDED.patient_brief,
      visible_data = EXCLUDED.visible_data,
      hidden_data = EXCLUDED.hidden_data,
      reference_excerpt = EXCLUDED.reference_excerpt,
      ai_recommendation = EXCLUDED.ai_recommendation,
      error_type = EXCLUDED.error_type,
      correct_action = EXCLUDED.correct_action,
      acceptable_modifications = EXCLUDED.acceptable_modifications,
      key_cue = EXCLUDED.key_cue,
      expert_rationale = EXCLUDED.expert_rationale,
      rubric = EXCLUDED.rubric,
      author = EXCLUDED.author,
      clinical_reviewer = EXCLUDED.clinical_reviewer,
      review_status = EXCLUDED.review_status,
      updated_at = now()
    RETURNING id, slug;
  `;
  const values = [
    seedCase.slug,
    seedCase.title,
    seedCase.programs,
    seedCase.difficulty,
    seedCase.patient_brief,
    JSON.stringify(seedCase.visible_data),
    JSON.stringify(seedCase.hidden_data),
    seedCase.reference_excerpt,
    JSON.stringify(seedCase.ai_recommendation),
    seedCase.error_type,
    seedCase.correct_action,
    seedCase.acceptable_modifications,
    seedCase.key_cue,
    seedCase.expert_rationale,
    JSON.stringify(seedCase.rubric),
    seedCase.author,
    seedCase.clinical_reviewer,
    seedCase.review_status,
  ];
  const result = await client.query(sql, values);
  console.log(`seeded case ${result.rows[0].slug} id=${result.rows[0].id}`);
} finally {
  client.release();
  await pool.end();
}
