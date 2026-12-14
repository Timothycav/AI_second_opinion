import { requireSession } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";

export default async function FacultyLayout({ children }: { children: React.ReactNode }) {
  await requireSession("faculty");
  return <>{children}</>;
}
