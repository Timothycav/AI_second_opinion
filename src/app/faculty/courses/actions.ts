"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  assignCaseSet,
  CourseError,
  createCaseSet,
  createCourse,
  getCourseForFaculty,
} from "@/lib/courses/server";
import { requireSession } from "@/lib/server/auth/session";

const CreateCourseSchema = z.object({
  name: z.string().trim().min(2, "Course name must be at least 2 characters."),
  term: z.string().trim().optional(),
  termLabel: z.string().trim().max(120).optional(),
  program: z.string().trim().max(120).optional(),
  level: z.string().trim().max(120).optional(),
  irbProtocolNumber: z.string().trim().max(120).optional(),
  researchEnabled: z.boolean().optional(),
  consentText: z.string().trim().max(5000).optional(),
});

export async function createCourseAction(formData: FormData) {
  const session = await requireSession("faculty");

  const parsed = CreateCourseSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    term: String(formData.get("term") ?? ""),
    termLabel: String(formData.get("term_label") ?? ""),
    program: String(formData.get("program") ?? ""),
    level: String(formData.get("level") ?? ""),
    irbProtocolNumber: String(formData.get("irb_protocol_number") ?? ""),
    researchEnabled: formData.get("research_enabled") === "1",
    consentText: String(formData.get("consent_text") ?? ""),
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid form." };
  }
  const row = await createCourse({
    facultyUserId: session.uid,
    name: parsed.data.name,
    term: parsed.data.term || null,
    termLabel: parsed.data.termLabel || null,
    program: parsed.data.program || null,
    level: parsed.data.level || null,
    irbProtocolNumber: parsed.data.irbProtocolNumber || null,
    researchEnabled: !!parsed.data.researchEnabled,
    consentText: parsed.data.consentText || null,
  });
  revalidatePath("/faculty/courses");
  redirect(`/faculty/courses/${row.id}`);
}

export async function createCaseSetAction(formData: FormData) {
  const session = await requireSession("faculty");
  const name = String(formData.get("name") ?? "").trim();
  const caseIds = formData.getAll("case_ids").map((v) => String(v)).filter(Boolean);
  const studyLabelRaw = String(formData.get("study_label") ?? "");
  const studyLabel =
    studyLabelRaw === "pre_test" || studyLabelRaw === "post_test" || studyLabelRaw === "practice"
      ? studyLabelRaw
      : null;
  if (name.length < 2) {
    return { ok: false as const, error: "Set name must be at least 2 characters." };
  }
  if (caseIds.length === 0) {
    return { ok: false as const, error: "Pick at least one case." };
  }
  try {
    const { set } = await createCaseSet({
      facultyUserId: session.uid,
      name,
      caseIds,
      studyLabel,
    });
    revalidatePath("/faculty/case-sets");
    redirect(`/faculty/case-sets/${set.id}`);
  } catch (err) {
    if (err instanceof CourseError) {
      return { ok: false as const, error: err.message };
    }
    throw err;
  }
}

export async function assignCaseSetAction(formData: FormData) {
  const session = await requireSession("faculty");
  const courseId = String(formData.get("course_id") ?? "");
  const caseSetId = String(formData.get("case_set_id") ?? "");
  const dueAtRaw = String(formData.get("due_at") ?? "");
  if (!courseId || !caseSetId || !dueAtRaw) {
    return { ok: false as const, error: "Course, set, and due date are required." };
  }
  const dueAt = new Date(dueAtRaw);
  if (Number.isNaN(dueAt.getTime())) {
    return { ok: false as const, error: "Due date is not a valid date." };
  }
  // Ownership check — a faculty member can only assign to their own courses.
  await getCourseForFaculty({ courseId, facultyUserId: session.uid });
  try {
    await assignCaseSet({
      courseId,
      caseSetId,
      dueAt,
      assignedByUserId: session.uid,
    });
    revalidatePath(`/faculty/courses/${courseId}`);
    redirect(`/faculty/courses/${courseId}`);
  } catch (err) {
    if (err instanceof CourseError) {
      return { ok: false as const, error: err.message };
    }
    throw err;
  }
}
