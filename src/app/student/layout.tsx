import { requireSession } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  await requireSession("student");
  return <>{children}</>;
}
