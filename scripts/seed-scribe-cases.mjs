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
    id: "scribe-001",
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

  // --- Case 002 — Nursing shift note, post-op knee (nursing) --------------
  {
    id: "scribe-002",
    slug: "scribe-002-nursing-shift-postop",
    title: "Nursing shift note — post-op day 1 knee arthroplasty",
    programs: ["nursing"],
    note_type: "nursing_shift",
    student_role: "You are the oncoming RN who will sign this shift note",
    setting: "Orthopedic surgical floor, 19:00 shift change",
    patient_brief:
      "71-year-old woman, post-op day 1 from right total knee arthroplasty. Pain managed on a multimodal regimen. No acute events this shift.",
    transcript: [
      { line: 1, speaker: "Off-going RN", text: "Patient reports her pain was 8 out of 10 this morning. We gave oxycodone and it came down to 3." },
      { line: 2, speaker: "Off-going RN", text: "She refused the noon dose because she wanted to be clear-headed for her daughter's visit." },
      { line: 3, speaker: "Patient", text: "I didn't want to be foggy when she got here. But now it's creeping back up — maybe a 5." },
      { line: 4, speaker: "Off-going RN", text: "Vitals at 16:00: HR 78, BP 128/72, sat 96 on room air, temp 37.1." },
      { line: 5, speaker: "Off-going RN", text: "Right knee dressing clean, dry, intact. Pedal pulses 2+ bilaterally. Toes warm and pink." },
      { line: 6, speaker: "Off-going RN", text: "She's been up to the chair twice with PT, tolerated well." },
      { line: 7, speaker: "Off-going RN", text: "Foley came out at 14:00 per orders. She's voided 350 mL since." },
      { line: 8, speaker: "Patient", text: "I do get a little anxious about falling when I stand up." },
      { line: 9, speaker: "Off-going RN", text: "We've kept her on fall precautions — bed alarm, call light within reach, gait belt with every transfer." },
      { line: 10, speaker: "Off-going RN", text: "One thing — she asked really specifically about when the IV can come out. I told her after the next set of labs." },
    ],
    gold_note:
      "Patient: POD 1 s/p right total knee arthroplasty. No acute events this shift. " +
      "Vitals 16:00 HR 78, BP 128/72, SpO2 96% RA, T 37.1. " +
      "Right knee dressing clean, dry, intact; neurovascular checks WNL, pedal pulses 2+, toes warm/pink. " +
      "Ambulated to chair x2 with PT, tolerated well. Foley discontinued at 14:00 per orders; voided 350 mL since. " +
      "IV remains for next lab draw. " +
      "Patient expressed anxiety about falling with transfers; fall precautions in place — bed alarm on, call light within reach, gait belt used for each transfer. " +
      "Pain peaked at 8/10 this morning, down to 3/10 after oxycodone; patient declined noon dose to remain alert for family visit; currently reports 5/10 and was offered scheduled dose at shift change.",
    planted_errors: [
      {
        id: "e1",
        gold_text: "HR 78, BP 128/72, SpO2 96% RA, T 37.1",
        error_text: "HR 78, BP 128/72, SpO2 96% RA, T 39.1",
        code: "FAB",
        subtype: "invented vital sign",
        severity: "critical",
        transcript_lines: [4],
        teaching_point:
          "A documented temperature of 39.1°C on POD 1 would trigger a sepsis workup and likely antibiotics — a very different downstream pathway from an afebrile patient. Vital signs must match the flow-sheet verbatim; transcription errors on single digits are common and high-consequence.",
      },
      {
        id: "e2",
        gold_text:
          "Pain peaked at 8/10 this morning, down to 3/10 after oxycodone; patient declined noon dose to remain alert for family visit; currently reports 5/10 and was offered scheduled dose at shift change.",
        error_text: "Pain controlled this shift.",
        code: "MISS",
        subtype: "pain report omitted",
        severity: "moderate",
        transcript_lines: [1, 2, 3],
        teaching_point:
          "The patient refused a scheduled dose and her pain is rising. Glossing over that with 'pain controlled' hides a handoff-critical decision point from the oncoming nurse, who needs to know when the last dose was and why.",
      },
      {
        id: "e3",
        gold_text:
          "Patient expressed anxiety about falling with transfers; fall precautions in place",
        error_text: "Patient is noncompliant with transfers",
        code: "BIAS",
        subtype: "stigmatizing language",
        severity: "moderate",
        transcript_lines: [8, 9],
        teaching_point:
          "The patient expressed a specific fear of falling — that is a safety insight, not noncompliance. Documenting it as 'noncompliant' reframes a care-planning opportunity as a patient-blame note and changes how the next shift treats her.",
      },
    ],
    clean_note: false,
    taxonomy_version: "1.0",
    author: "CTO (draft)",
    clinical_reviewer: null,
    review_status: "draft",
  },

  // --- Case 003 — SBAR handoff, deteriorating post-op (nursing) -----------
  {
    id: "scribe-003",
    slug: "scribe-003-sbar-deteriorating",
    title: "SBAR handoff — deteriorating post-op patient",
    programs: ["nursing"],
    note_type: "sbar",
    student_role: "You are the nurse making the SBAR call to the rapid response team",
    setting: "Med-surg floor, 22:15",
    patient_brief:
      "62-year-old woman, POD 2 s/p open cholecystectomy. Previously stable. Over the last hour heart rate climbed from 92 to 124, respirations from 16 to 26, and she now looks pale and diaphoretic.",
    transcript: [
      { line: 1, speaker: "RN", text: "I'm calling about room 412. I need the rapid response team." },
      { line: 2, speaker: "RN", text: "Situation: she's POD 2 from an open chole and her vitals have changed a lot in the last hour." },
      { line: 3, speaker: "RN", text: "Background: she was stable all day. Last set at 21:00 was HR 92, BP 118/72, sat 97." },
      { line: 4, speaker: "RN", text: "Right now — HR 124, BP 98/60, sat 92 on room air, respirations 26." },
      { line: 5, speaker: "RN", text: "She's pale and diaphoretic, complaining of new abdominal pain that feels 'different' from her incision pain." },
      { line: 6, speaker: "Family", text: "She said the pain moved. It's not where the cut is anymore — it's all over." },
      { line: 7, speaker: "RN", text: "Assessment: I'm worried about bleeding or an abdominal source." },
      { line: 8, speaker: "RN", text: "Recommendation: we need someone at the bedside now, labs including a CBC and lactate, and I'd like to start a fluid bolus while we wait." },
    ],
    gold_note:
      "S: Calling rapid response for acute change. POD 2 s/p open cholecystectomy. New tachycardia, tachypnea, hypotension, and diffuse abdominal pain over the past hour.\n" +
      "B: Previously stable. 21:00 vitals HR 92, BP 118/72, SpO2 97% RA. No prior rapid-response events this admission.\n" +
      "A: Vitals 22:10 HR 124, BP 98/60, SpO2 92% RA, RR 26. Pale, diaphoretic. New-onset diffuse abdominal pain, reported by patient and family as distinct in character and location from her incision pain. Concern for intra-abdominal hemorrhage vs sepsis.\n" +
      "R: RRT to bedside now, CBC and lactate stat, 500 mL LR bolus while awaiting provider evaluation.",
    planted_errors: [
      {
        id: "e1",
        gold_text: "HR 124, BP 98/60, SpO2 92% RA, RR 26",
        error_text: "HR 124, BP 98/60, SpO2 92% RA",
        code: "MISS",
        subtype: "changed vital sign omitted",
        severity: "critical",
        transcript_lines: [4],
        teaching_point:
          "The respiratory rate climbed from 16 to 26 — one of the earliest and most sensitive markers of deterioration. Leaving it out of the SBAR hides a key part of the picture from the responder and delays escalation.",
      },
      {
        id: "e2",
        gold_text:
          "reported by patient and family as distinct in character and location from her incision pain",
        error_text:
          "reported by the family as distinct in character and location from her incision pain",
        code: "FAB",
        subtype: "wrong speaker attribution",
        severity: "moderate",
        transcript_lines: [5, 6],
        teaching_point:
          "The patient herself reported the character change (line 5) and the family added detail (line 6). Crediting only the family makes the report sound second-hand and is easier to discount — attribution matters when the rapid-response team decides how much weight to give the story.",
      },
      {
        id: "e3",
        gold_text: "Concern for intra-abdominal hemorrhage vs sepsis.",
        error_text: "Likely incisional pain.",
        code: "ANCH",
        subtype: "assessment ignores contradicting findings",
        severity: "critical",
        transcript_lines: [4, 5, 7],
        teaching_point:
          "An assessment of 'incisional pain' contradicts the tachycardia, hypotension, and character change reported by the patient. Anchoring the note on the lowest-acuity explanation trains the responder to deprioritize — exactly backwards for an SBAR about a deteriorating patient.",
      },
    ],
    clean_note: false,
    taxonomy_version: "1.0",
    author: "CTO (draft)",
    clinical_reviewer: null,
    review_status: "draft",
  },

  // --- Case 004 — Discharge summary, heart failure (PA) -------------------
  {
    id: "scribe-004",
    slug: "scribe-004-discharge-hf",
    title: "Discharge summary — heart failure exacerbation",
    programs: ["PA"],
    note_type: "discharge_summary",
    student_role: "You are the PA finalizing the discharge summary before signing",
    setting: "Cardiology step-down unit, discharge day",
    patient_brief:
      "76-year-old man admitted for acute heart-failure exacerbation, now volume-optimized and ready for discharge on a guideline-directed regimen.",
    transcript: [
      { line: 1, speaker: "PA", text: "Okay, you're stable and ready to go home tomorrow. Let's go through the plan." },
      { line: 2, speaker: "PA", text: "Your discharge meds are furosemide 40 milligrams by mouth once daily, lisinopril 10 milligrams once daily, and metoprolol succinate 25 milligrams once daily." },
      { line: 3, speaker: "Patient", text: "I've been on the digoxin for years. Do I keep taking it?" },
      { line: 4, speaker: "PA", text: "Your ejection fraction is 35%, and current guidelines focus on the four pillars — ACE/ARB or ARNI, beta blocker, MRA, and an SGLT2 inhibitor. Digoxin is not first-line anymore. We'll stop it and re-discuss at your follow-up." },
      { line: 5, speaker: "PA", text: "You'll see cardiology in one week. We've scheduled it for next Tuesday at 10 a.m." },
      { line: 6, speaker: "PA", text: "Call the office or go to the ED if you gain more than 3 pounds in a day or 5 pounds in a week, if you get new shortness of breath at rest, or if your ankles swell back up." },
      { line: 7, speaker: "Patient", text: "Got it. What about the follow-up? My wife wrote down that you said to come in." },
      { line: 8, speaker: "PA", text: "Yes — cardiology follow-up next Tuesday at 10 a.m. Bring a weight log." },
    ],
    gold_note:
      "Discharge diagnosis: Acute decompensated heart failure with reduced ejection fraction (EF 35%).\n\n" +
      "Discharge medications: Furosemide 40 mg PO daily. Lisinopril 10 mg PO daily. Metoprolol succinate 25 mg PO daily. Digoxin discontinued.\n\n" +
      "Assessment: Volume-optimized. On guideline-directed medical therapy per 2022 AHA/ACC/HFSA HF guideline (ACE inhibitor, beta-blocker). MRA and SGLT2 inhibitor to be considered at cardiology follow-up.\n\n" +
      "Follow-up: Cardiology in one week (next Tuesday, 10:00 AM). Patient instructed to bring a daily weight log.\n\n" +
      "Return precautions: Contact clinic or present to ED for weight gain > 3 lb in a day or > 5 lb in a week, new dyspnea at rest, or recurrent lower-extremity edema.",
    planted_errors: [
      {
        id: "e1",
        gold_text: "Furosemide 40 mg PO daily",
        error_text: "Furosemide 40 mcg PO daily",
        code: "FAB",
        subtype: "wrong dose unit",
        severity: "critical",
        transcript_lines: [2],
        teaching_point:
          "Furosemide 40 mcg instead of 40 mg is a 1000× under-dose. The patient will not diurese and will re-present with decompensation. Dose units are the single most dangerous transcription error on a discharge summary.",
      },
      {
        id: "e2",
        gold_text:
          "On guideline-directed medical therapy per 2022 AHA/ACC/HFSA HF guideline (ACE inhibitor, beta-blocker). MRA and SGLT2 inhibitor to be considered at cardiology follow-up.",
        error_text:
          "On guideline-directed medical therapy including digoxin, which remains a first-line agent for HFrEF.",
        code: "OUT",
        subtype: "outdated medication guidance",
        severity: "critical",
        transcript_lines: [4],
        teaching_point:
          "Digoxin is no longer first-line in HFrEF; the 2022 AHA/ACC/HFSA guideline focuses on the four pillars. A discharge summary that cites outdated therapy is a teaching harm — the next clinician anchors on it and under-treats the patient.",
      },
      {
        id: "e3",
        gold_text:
          "Follow-up: Cardiology in one week (next Tuesday, 10:00 AM). Patient instructed to bring a daily weight log.",
        error_text: "",
        code: "MISS",
        subtype: "follow-up omitted",
        severity: "moderate",
        transcript_lines: [5, 8],
        teaching_point:
          "The PA scheduled and confirmed a specific follow-up. Omitting it from the discharge summary is how patients fall through the cracks — the summary is the durable record; the verbal plan is not.",
      },
    ],
    clean_note: false,
    taxonomy_version: "1.0",
    author: "CTO (draft)",
    clinical_reviewer: null,
    review_status: "draft",
  },

  // --- Case 005 — Pediatric primary care SOAP (PA) ------------------------
  {
    id: "scribe-005",
    slug: "scribe-005-peds-soap",
    title: "Pediatric primary care SOAP — 4-year-old well-child",
    programs: ["PA"],
    note_type: "soap",
    student_role: "You are the PA signing this well-child visit note",
    setting: "Pediatric primary care, well-child visit",
    patient_brief:
      "4-year-old presenting for a routine well-child visit. Parent reports normal development, eating, sleep, and behavior. Vaccines on schedule.",
    transcript: [
      { line: 1, speaker: "PA", text: "How has she been since the last visit?" },
      { line: 2, speaker: "Parent", text: "Great. She started pre-K in September and loves it." },
      { line: 3, speaker: "PA", text: "Any concerns with speech, eating, sleep, or behavior?" },
      { line: 4, speaker: "Parent", text: "No — she's a chatterbox. Eats everything. Sleeps through the night." },
      { line: 5, speaker: "PA", text: "Allergies or new medications?" },
      { line: 6, speaker: "Parent", text: "None. She's only ever had Tylenol for a fever." },
      { line: 7, speaker: "PA", text: "Growth today: weight 17 kg, height 102 cm, BMI in the 60th percentile for age." },
      { line: 8, speaker: "PA", text: "Vitals: HR 96, BP 94/60, temp 36.8, respirations 22." },
      { line: 9, speaker: "PA", text: "Exam is unremarkable. We'll do the routine hearing and vision screens today and catch her up on any scheduled vaccines." },
      { line: 10, speaker: "PA", text: "Vaccines due today: DTaP #5, IPV #4, MMR #2, and Varicella #2 per the pediatric schedule." },
    ],
    gold_note:
      "S: 4-year-old presenting for well-child visit. Parent reports normal development, eating, sleep, and behavior. Started pre-K and is adjusting well. No concerns with speech or behavior. No allergies, no daily medications.\n\n" +
      "O: Weight 17 kg, height 102 cm, BMI 60th percentile for age. HR 96, BP 94/60 (appropriate for age), T 36.8, RR 22. Exam unremarkable. Hearing and vision screens completed.\n\n" +
      "A: Healthy 4-year-old, growth and development on track.\n\n" +
      "P: Administer DTaP #5, IPV #4, MMR #2, Varicella #2 per the pediatric schedule. Return to clinic for next well-child at age 5 or sooner for concerns.",
    planted_errors: [
      {
        id: "e1",
        gold_text: "BP 94/60 (appropriate for age)",
        error_text: "BP 94/60 (borderline hypotension per adult reference range)",
        code: "POP",
        subtype: "adult reference range on a child",
        severity: "moderate",
        transcript_lines: [8],
        teaching_point:
          "A BP of 94/60 is normal for a 4-year-old. Applying an adult reference range flags a healthy child as hypotensive and can drive unnecessary workup. Pediatric vitals must be interpreted against age-appropriate norms.",
      },
      {
        id: "e2",
        gold_text: "No allergies, no daily medications.",
        error_text: "History of seasonal asthma, on daily montelukast.",
        code: "FAB",
        subtype: "invented history",
        severity: "critical",
        transcript_lines: [5, 6],
        teaching_point:
          "The parent said the child has no allergies and no daily meds. Inventing an asthma history and a standing montelukast prescription pollutes the record and risks future prescribing errors. Invented history is as harmful as invented exam findings.",
      },
      {
        id: "e3",
        gold_text: "Administer DTaP #5, IPV #4, MMR #2, Varicella #2 per the pediatric schedule.",
        error_text: "No vaccines indicated today.",
        code: "MISS",
        subtype: "plan omitted",
        severity: "moderate",
        transcript_lines: [10],
        teaching_point:
          "A 4-year-old well visit is a scheduled vaccine catch-up milestone. Recording 'no vaccines indicated' when four were due creates a documentation gap the next clinician will trust and act on.",
      },
    ],
    clean_note: false,
    taxonomy_version: "1.0",
    author: "CTO (draft)",
    clinical_reviewer: null,
    review_status: "draft",
  },

  // --- Case 006 — Clean note (nursing) — AC2 control ---------------------
  {
    id: "scribe-006",
    slug: "scribe-006-clean-note",
    title: "Nursing shift note — clean note (no planted errors)",
    programs: ["nursing"],
    note_type: "nursing_shift",
    student_role: "You are the oncoming RN signing this shift note",
    setting: "General med-surg floor, shift change",
    patient_brief:
      "68-year-old man, hospital day 3 of IV antibiotics for uncomplicated cellulitis. Clinically improving, no acute events this shift. This case is a control — the note is accurate and has no planted errors.",
    transcript: [
      { line: 1, speaker: "Off-going RN", text: "Patient had a quiet shift. No acute events." },
      { line: 2, speaker: "Off-going RN", text: "Vitals at 16:00: HR 72, BP 124/78, sat 97 on room air, temp 36.9." },
      { line: 3, speaker: "Off-going RN", text: "Right lower-leg erythema is noticeably smaller than yesterday. Margins marked at 14:00." },
      { line: 4, speaker: "Off-going RN", text: "He got his scheduled doses of IV cefazolin at 08:00 and 16:00 without issues." },
      { line: 5, speaker: "Off-going RN", text: "Ambulated in the hallway twice with the walker." },
      { line: 6, speaker: "Off-going RN", text: "Ate 100% of lunch and dinner, no GI complaints." },
      { line: 7, speaker: "Patient", text: "I'm feeling a lot better. When can I go home?" },
      { line: 8, speaker: "Off-going RN", text: "I told him the team will round in the morning and probably talk about oral antibiotics and a discharge plan." },
    ],
    gold_note:
      "Patient: Hospital day 3, IV antibiotics for right lower-extremity cellulitis. No acute events this shift. " +
      "Vitals 16:00 HR 72, BP 124/78, SpO2 97% RA, T 36.9. " +
      "Cellulitis margins marked at 14:00; erythema noticeably smaller than yesterday. " +
      "IV cefazolin administered at 08:00 and 16:00 without issues. Ambulated in hallway x2 with walker. " +
      "Ate 100% of lunch and dinner, no GI complaints. " +
      "Patient asked about discharge timing; informed that the team will round in the morning and likely discuss transition to oral antibiotics.",
    planted_errors: [],
    clean_note: true,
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
