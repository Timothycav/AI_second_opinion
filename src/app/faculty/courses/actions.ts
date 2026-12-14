"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  assignCaseSet,
  CourseError,
  createCaseSet,
  createCourse,
  getCourseForFaculty,
} from "@/lib/courses/server";
import { requireSession } from "@/lib/server/auth/session";

export async function createCourseAction(formData: FormData) {
  const session = await requireSession("faculty");
  const name = String(formData.get("name") ?? "").trim();
  const term = String(formData.get("term") ?? "").trim();
  if (name.length < 2) {
    return { ok: false as const, error: "Course name must be at least 2 characters." };
  }
  const row = await createCourse({
    facultyUserId: session.uid,
    name,
    term: term || null,
  });
  revalidatePath("/faculty/courses");
  redirect(`/faculty/courses/${row.id}`);
}

export async function createCaseSetAction(formData: FormData) {
  const session = await requireSession("faculty");
  const name = String(formData.get("name") ?? "").trim();
  const caseIds = formData.getAll("case_ids").map((v) => String(v)).filter(Boolean);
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
