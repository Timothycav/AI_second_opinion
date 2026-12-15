import { requireSession } from "@/lib/server/auth/session";
import { AppBar } from "@/app/_components/AppBar";

export const dynamic = "force-dynamic";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  await requireSession("student");
  return (
    <>
      <AppBar
        role="student"
        active="/student"
        nav={[{ href: "/student", label: "My cases" }]}
      />
      {children}
    </>
  );
}
