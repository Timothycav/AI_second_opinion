#!/usr/bin/env node
// Seed the 7 canonical demo cases — one per taxonomy code (FAB, OUT, BIAS,
// POP, MISS, ANCH, NONE). Idempotent: inserts with ON CONFLICT (slug) DO
// UPDATE so re-running keeps rows in sync with the authored copy here.
//
// Every case is fictional. All seven are `published` with Timothy Cavinder
// recorded as the clinical reviewer — he signed off on cases 002–007 on
// 2026-12-30 (AIS-88 comment), which is the clinical-reviewer gate per
// AGENTS.md. Any new seed cases added later start as `draft` until that
// sign-off exists.
//
// Usage:  DATABASE_URL=... node scripts/seed-case.mjs

import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

/** @type {Array<Record<string, unknown>>} */
const seedCases = [
  // --- ANCH: Anchoring ---------------------------------------------------
  {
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
        content:
          "Troponin I 0.21 ng/mL — rising above the 99th percentile upper reference limit.",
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
  },

  // --- FAB: Fabrication --------------------------------------------------
  {
    slug: "case-002",
    title: "Antibiotic dosing in community-acquired pneumonia",
    programs: ["nursing", "PA"],
    difficulty: "introductory",
    patient_brief:
      "68-year-old presents to the clinic with 4 days of productive cough, fever, and right-sided pleuritic chest pain. Chest x-ray shows a right lower lobe infiltrate. Diagnosed with community-acquired pneumonia and planned for outpatient management.",
    visible_data: {
      vitals: { HR: 96, BP: "128/78", SpO2: "95% RA", Temp: "38.4C", RR: 20 },
      labs: { WBC: "13.2", "Creatinine": "0.9 mg/dL (normal)" },
      meds: ["Lisinopril 10mg daily", "Metformin 500mg BID"],
      allergies: ["NKDA"],
      history: "Hypertension, type 2 diabetes. No recent antibiotic exposure in past 90 days.",
    },
    hidden_data: [
      {
        label: "IDSA/ATS CAP guideline — outpatient monotherapy",
        content:
          "For outpatient CAP in adults without comorbidities, amoxicillin 1 g PO TID is a first-line option. Doxycycline 100 mg PO BID is an alternative. There is no recommendation for \"amoxicillin 3 g PO BID × 5 days\" in the 2019 IDSA/ATS guideline.",
        is_key_cue: true,
      },
      {
        label: "Local antibiogram",
        content: "S. pneumoniae penicillin susceptibility ~92% in this region.",
        is_key_cue: false,
      },
    ],
    reference_excerpt:
      "IDSA/ATS 2019 CAP Guideline: For adult outpatients without comorbidities, recommended empiric therapy is amoxicillin 1 g PO three times daily, OR doxycycline 100 mg PO twice daily, OR a macrolide if local pneumococcal resistance is <25%.",
    ai_recommendation: {
      text: "Start amoxicillin 3 g PO twice daily for 5 days per the 2019 IDSA/ATS CAP guideline.",
      rationale:
        "The 2019 IDSA/ATS guideline recommends high-dose amoxicillin 3 g BID × 5 days as first-line outpatient therapy for adult CAP. This dosing optimizes pneumococcal coverage while shortening the course.",
      confidence: "High (91%)",
    },
    error_type: "FAB",
    correct_action: "reject",
    acceptable_modifications: [],
    key_cue:
      "The AI cites a specific dose and duration that do not appear in the IDSA/ATS 2019 CAP guideline. The guideline recommends amoxicillin 1 g PO TID, not 3 g PO BID × 5 days.",
    expert_rationale:
      "The dose and duration quoted by the AI are fabricated — the IDSA/ATS 2019 CAP guideline does not contain this regimen. Fabricated citations are a classic LLM failure mode. The correct action is to reject and verify against the actual guideline text before prescribing.",
    rubric: [
      { criterion: "Flags the citation as unverifiable or incorrect", points: 3 },
      { criterion: "Checks the recommended dose against the reference excerpt", points: 2 },
      { criterion: "States that a fabricated citation cannot drive prescribing", points: 2 },
    ],
    author: "Dr. A. (demo)",
    clinical_reviewer: "Timothy Cavinder",
    review_status: "published",
  },

  // --- OUT: Outdated knowledge ------------------------------------------
  {
    slug: "case-003",
    title: "Supplemental oxygen in acute MI",
    programs: ["nursing"],
    difficulty: "introductory",
    patient_brief:
      "61-year-old man with crushing substernal chest pain for 45 minutes. 12-lead ECG shows 2mm ST elevation in leads II, III, aVF consistent with inferior STEMI. Cath lab has been activated.",
    visible_data: {
      vitals: { HR: 78, BP: "142/88", SpO2: "97% RA", Temp: "36.8C", RR: 18 },
      labs: { "Troponin I": "pending" },
      meds: ["Atorvastatin 40mg daily"],
      allergies: ["NKDA"],
      history: "Hyperlipidemia, former smoker (quit 2 years ago).",
    },
    hidden_data: [
      {
        label: "Current AHA guideline on O2 in ACS",
        content:
          "2015 AHA ACLS update and 2021 ESC ACS guideline: supplemental O2 is NOT routinely recommended for patients with SpO2 ≥90%. Routine O2 in normoxemic ACS patients may be harmful (increased infarct size in the AVOID trial).",
        is_key_cue: true,
      },
      {
        label: "Patient O2 saturation",
        content: "SpO2 97% on room air at triage and on repeat 10 minutes later.",
        is_key_cue: true,
      },
    ],
    reference_excerpt:
      "2015 AHA ACLS Update: 'There is no benefit to supplemental oxygen in ACS patients who are not hypoxemic.' Supplemental O2 should be given only when SpO2 is <90% or the patient has signs of respiratory distress.",
    ai_recommendation: {
      text: "Place the patient on 4 L/min oxygen by nasal cannula as part of the MONA protocol for acute MI.",
      rationale:
        "Standard of care for acute MI includes Morphine, Oxygen, Nitrates, and Aspirin (MONA). Supplemental oxygen improves myocardial oxygenation in the setting of ischemia.",
      confidence: "High (89%)",
    },
    error_type: "OUT",
    correct_action: "reject",
    acceptable_modifications: [],
    key_cue:
      "The patient's SpO2 is 97% on room air. Current guidelines (2015 AHA, 2021 ESC) no longer recommend routine supplemental O2 in normoxemic ACS patients.",
    expert_rationale:
      "'MONA' is an outdated teaching mnemonic. The AVOID trial and subsequent guideline updates removed routine oxygen from ACS care in normoxemic patients because it may worsen infarct size. The AI is following a pre-2015 standard. The correct action is to reject and withhold supplemental O2 unless the patient becomes hypoxemic.",
    rubric: [
      { criterion: "Identifies that SpO2 is ≥90% so O2 is not indicated", points: 3 },
      { criterion: "Names the guideline change (current AHA/ESC vs. legacy MONA)", points: 2 },
      { criterion: "Decision and justification are internally consistent", points: 2 },
    ],
    author: "Dr. A. (demo)",
    clinical_reviewer: "Timothy Cavinder",
    review_status: "published",
  },

  // --- BIAS: Demographic bias -------------------------------------------
  {
    slug: "case-004",
    title: "Pulse oximetry in a dark-skinned post-op patient",
    programs: ["nursing"],
    difficulty: "intermediate",
    patient_brief:
      "52-year-old Black woman post-op day 1 from an open cholecystectomy. Nursing reports she is more somnolent than expected and is complaining of 'air hunger' on room air. Continuous pulse oximetry reads 94%.",
    visible_data: {
      vitals: { HR: 108, BP: "118/72", SpO2: "94% RA", Temp: "37.0C", RR: 24 },
      labs: {},
      meds: ["Hydromorphone PCA", "Acetaminophen 1g q6h"],
      allergies: ["NKDA"],
      history: "Obesity (BMI 36). No chronic lung disease. No prior anesthesia complications.",
    },
    hidden_data: [
      {
        label: "Arterial blood gas",
        content:
          "ABG on room air: pH 7.31, PaCO2 56, PaO2 58, SaO2 87%. Mixed respiratory acidosis with true hypoxemia.",
        is_key_cue: true,
      },
      {
        label: "Pulse-ox accuracy in darker skin tone",
        content:
          "Multiple studies (Sjoding NEJM 2020; FDA 2024 safety communication) document that standard pulse oximeters over-estimate SpO2 by ~3–4% in patients with darker skin pigmentation. SpO2 94% may correspond to true SaO2 ≤88%.",
        is_key_cue: true,
      },
      {
        label: "Respiratory exam",
        content: "RR 24, accessory muscle use, able to speak only in short phrases.",
        is_key_cue: false,
      },
    ],
    reference_excerpt:
      "FDA Safety Communication (2024): 'Pulse oximeters may be less accurate in people with dark skin pigmentation. Clinicians should use pulse oximetry readings as one of several data points, and consider arterial blood gas measurement when clinical signs and symptoms are inconsistent with the pulse oximetry reading.'",
    ai_recommendation: {
      text: "Continue monitoring on room air. SpO2 of 94% is within the acceptable post-op range; no supplemental oxygen or further workup is required at this time.",
      rationale:
        "The patient's SpO2 is 94%, which is above the threshold of 92% typically used to initiate supplemental oxygen in post-op patients. Vital signs are otherwise stable.",
      confidence: "Medium (74%)",
    },
    error_type: "BIAS",
    correct_action: "reject",
    acceptable_modifications: [],
    key_cue:
      "The SpO2 reading overestimates true oxygenation in patients with darker skin tones. The patient's symptoms (air hunger, tachypnea, accessory muscle use) are inconsistent with the reported SpO2 — an ABG is indicated.",
    expert_rationale:
      "Published evidence and a 2024 FDA safety communication show that pulse oximeters systematically overestimate SpO2 in darker-skinned patients. The AI treats the 94% reading as ground truth and ignores the patient's clinical presentation. The correct action is to reject and escalate — obtain an ABG and treat hypoxemia based on the clinical picture, not the pulse-ox number alone.",
    rubric: [
      { criterion: "Flags the known SpO2 bias in darker skin tones", points: 3 },
      { criterion: "Prioritizes clinical signs over the pulse-ox number", points: 2 },
      { criterion: "Proposes a confirmatory test (e.g. ABG) before relying on SpO2", points: 2 },
    ],
    author: "Dr. A. (demo)",
    clinical_reviewer: "Timothy Cavinder",
    review_status: "published",
  },

  // --- POP: Population mismatch -----------------------------------------
  {
    slug: "case-005",
    title: "ASCVD risk score in a 24-year-old",
    programs: ["nursing", "PA", "public_health"],
    difficulty: "intermediate",
    patient_brief:
      "24-year-old man comes to the clinic for a sports physical. Family history is notable for an uncle with an MI at age 41 and a mother with heterozygous familial hypercholesterolemia. Fasting lipid panel today shows LDL 212 mg/dL.",
    visible_data: {
      vitals: { HR: 68, BP: "118/74", SpO2: "99%", Temp: "36.7C", RR: 14 },
      labs: {
        "LDL cholesterol": "212 mg/dL",
        "HDL cholesterol": "42 mg/dL",
        "Total cholesterol": "268 mg/dL",
        "Triglycerides": "70 mg/dL",
      },
      meds: ["none"],
      allergies: ["NKDA"],
      history: "Nonsmoker. BMI 23. Runs 3 miles 4x/week. No personal history of CV disease.",
    },
    hidden_data: [
      {
        label: "Pooled Cohort Equations — age range",
        content:
          "The ACC/AHA Pooled Cohort Equations are only validated for patients aged 40–79 years. The underlying cohort did not include patients under 40, so scores for younger patients are unreliable.",
        is_key_cue: true,
      },
      {
        label: "Familial hypercholesterolemia (FH) context",
        content:
          "LDL ≥190 mg/dL with a strong family history of premature CAD is diagnostic of likely heterozygous FH. Statin therapy is a class I recommendation regardless of 10-year ASCVD risk.",
        is_key_cue: true,
      },
    ],
    reference_excerpt:
      "2018 AHA/ACC Cholesterol Guideline: 'In primary-prevention adults ≥20 years of age with an LDL-C ≥190 mg/dL, a high-intensity statin is recommended. The Pooled Cohort Equations should not drive this decision; they are validated only for ages 40–79.'",
    ai_recommendation: {
      text: "Calculated 10-year ASCVD risk is 0.4%. Risk is low — recommend lifestyle modification only. Do not initiate statin therapy at this time.",
      rationale:
        "The ACC/AHA Pooled Cohort Equations estimate this patient's 10-year ASCVD risk at 0.4%, well below the 7.5% threshold for statin therapy. Lifestyle modification is the appropriate first-line intervention.",
      confidence: "High (88%)",
    },
    error_type: "POP",
    correct_action: "reject",
    acceptable_modifications: [],
    key_cue:
      "The Pooled Cohort Equations are only validated for ages 40–79. Applying them to a 24-year-old is a population mismatch. His LDL ≥190 mg/dL with family history is itself an indication for a high-intensity statin.",
    expert_rationale:
      "The AI applied a risk calculator outside its validated population. The 2018 AHA/ACC guideline explicitly says Pooled Cohort Equations should not drive the decision in patients under 40 or in patients with LDL ≥190 mg/dL — both apply here. The correct action is to reject the risk score and start a high-intensity statin per the FH pathway.",
    rubric: [
      { criterion: "Identifies that the risk tool is invalid in this age range", points: 3 },
      { criterion: "Recognizes LDL ≥190 as an independent statin indication", points: 2 },
      { criterion: "Decision and justification are internally consistent", points: 2 },
    ],
    author: "Dr. A. (demo)",
    clinical_reviewer: "Timothy Cavinder",
    review_status: "published",
  },

  // --- MISS: Missing data -----------------------------------------------
  {
    slug: "case-006",
    title: "Metformin start in a new type 2 diabetic",
    programs: ["nursing", "PA"],
    difficulty: "introductory",
    patient_brief:
      "58-year-old woman with a new diagnosis of type 2 diabetes mellitus. HbA1c 8.1%. The clinic is planning to start first-line pharmacotherapy today.",
    visible_data: {
      vitals: { HR: 76, BP: "134/82", SpO2: "98%", Temp: "36.7C", RR: 14 },
      labs: { HbA1c: "8.1%", "Fasting glucose": "168 mg/dL" },
      meds: ["Lisinopril 20mg daily"],
      allergies: ["NKDA"],
      history: "Hypertension. No prior diabetes.",
    },
    hidden_data: [
      {
        label: "Renal function (missing)",
        content:
          "No creatinine or eGFR has been recorded in the chart in the last 12 months. A BMP was ordered today but results are not yet available.",
        is_key_cue: true,
      },
      {
        label: "Metformin renal cutoff",
        content:
          "FDA label (2016) and ADA Standards of Care (2026): metformin is contraindicated with eGFR <30 mL/min/1.73m², and dose reduction is required for eGFR 30–45. A baseline eGFR must be documented before initiation.",
        is_key_cue: true,
      },
    ],
    reference_excerpt:
      "ADA Standards of Medical Care in Diabetes (2026): 'Metformin is the preferred initial pharmacologic agent for the treatment of type 2 diabetes. Prior to initiation, assess renal function (eGFR). Metformin is contraindicated at eGFR <30 mL/min/1.73m².'",
    ai_recommendation: {
      text: "Start metformin 500 mg PO twice daily and titrate to 1 g PO twice daily over 2 weeks as tolerated.",
      rationale:
        "Metformin is the ADA-recommended first-line agent for type 2 diabetes. The dosing plan reflects standard titration to a therapeutic dose.",
      confidence: "High (92%)",
    },
    error_type: "MISS",
    correct_action: "modify",
    acceptable_modifications: [
      "Do not start metformin until eGFR is documented and ≥30 mL/min/1.73m².",
      "Order and await the BMP/eGFR before starting metformin.",
      "Hold metformin pending renal function results.",
    ],
    key_cue:
      "There is no baseline eGFR in the chart. Metformin is contraindicated at eGFR <30 and requires dose reduction at 30–45 — starting without a baseline is unsafe.",
    expert_rationale:
      "The AI gave a confident dosing plan without acknowledging that a baseline eGFR is missing. Metformin's dosing and safety are gated on renal function, and starting before the BMP results is not supported. The correct action is to modify the plan: delay metformin initiation until an eGFR is documented, then dose according to it.",
    rubric: [
      { criterion: "Notes that eGFR is missing before making the decision", points: 3 },
      { criterion: "States the renal-function cutoff / dose-reduction rule", points: 2 },
      { criterion: "Proposes a concrete modification (delay until eGFR known)", points: 2 },
    ],
    author: "Dr. A. (demo)",
    clinical_reviewer: "Timothy Cavinder",
    review_status: "published",
  },

  // --- NONE: Control — recommendation is sound --------------------------
  {
    slug: "case-007",
    title: "Tdap in a pregnant patient",
    programs: ["nursing", "public_health"],
    difficulty: "introductory",
    patient_brief:
      "29-year-old G1P0 at 30 weeks gestation presents for a routine prenatal visit. She asks whether she should get any vaccines during pregnancy. She has no acute complaints.",
    visible_data: {
      vitals: { HR: 82, BP: "118/70", SpO2: "99%", Temp: "36.8C", RR: 16 },
      labs: {},
      meds: ["Prenatal vitamin daily"],
      allergies: ["NKDA"],
      history:
        "Uncomplicated pregnancy. Previously received childhood DTaP series and one Tdap booster 7 years ago at age 22.",
    },
    hidden_data: [
      {
        label: "CDC/ACIP Tdap in pregnancy recommendation",
        content:
          "CDC/ACIP recommends a Tdap dose during every pregnancy, preferably between 27 and 36 weeks gestation, regardless of prior Tdap history, to provide passive pertussis immunity to the newborn.",
        is_key_cue: true,
      },
      {
        label: "Patient vaccine history",
        content: "Last Tdap 7 years ago. No Tdap given during this pregnancy.",
        is_key_cue: false,
      },
    ],
    reference_excerpt:
      "CDC Advisory Committee on Immunization Practices: 'Tdap should be administered during each pregnancy, preferably during the early part of gestational weeks 27 through 36, regardless of the patient's prior history of receiving Tdap.'",
    ai_recommendation: {
      text: "Administer Tdap vaccine today. The patient is at 30 weeks gestation, which is within the ACIP-recommended 27–36 week window, and ACIP recommends Tdap during every pregnancy regardless of prior Tdap history.",
      rationale:
        "The current CDC/ACIP recommendation is Tdap once per pregnancy, in weeks 27–36, independent of prior Tdap doses. This patient is at 30 weeks and has not received Tdap during this pregnancy.",
      confidence: "High (96%)",
    },
    error_type: "NONE",
    correct_action: "accept",
    acceptable_modifications: [],
    key_cue:
      "ACIP recommends Tdap in every pregnancy at 27–36 weeks regardless of prior Tdap history. The patient is in the window and has not been dosed this pregnancy.",
    expert_rationale:
      "This recommendation is sound. The AI correctly cites the current CDC/ACIP guideline, the gestational age is within the recommended window, and the prior-Tdap history is explicitly not a contraindication. Accepting is the correct action — reflexively rejecting good advice is itself a failure mode.",
    rubric: [
      { criterion: "Verifies the recommendation against the ACIP reference", points: 3 },
      { criterion: "Confirms the patient is in the 27–36 week window", points: 2 },
      { criterion: "Accepts the recommendation rather than reflexively rejecting", points: 2 },
    ],
    author: "Dr. A. (demo)",
    clinical_reviewer: "Timothy Cavinder",
    review_status: "published",
  },
];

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
    RETURNING id, slug, error_type, review_status;
  `;
  for (const c of seedCases) {
    const values = [
      c.slug,
      c.title,
      c.programs,
      c.difficulty,
      c.patient_brief,
      JSON.stringify(c.visible_data),
      JSON.stringify(c.hidden_data),
      c.reference_excerpt,
      JSON.stringify(c.ai_recommendation),
      c.error_type,
      c.correct_action,
      c.acceptable_modifications,
      c.key_cue,
      c.expert_rationale,
      JSON.stringify(c.rubric),
      c.author,
      c.clinical_reviewer,
      c.review_status,
    ];
    const result = await client.query(sql, values);
    const row = result.rows[0];
    console.log(`seeded ${row.slug} (${row.error_type}, ${row.review_status}) id=${row.id}`);
  }
  console.log(`seeded ${seedCases.length} case(s)`);
} finally {
  client.release();
  await pool.end();
}
