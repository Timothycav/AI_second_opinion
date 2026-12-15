import { requireSession } from "@/lib/server/auth/session";
import { AppBar } from "@/app/_components/AppBar";

export const dynamic = "force-dynamic";

export default async function FacultyLayout({ children }: { children: React.ReactNode }) {
  await requireSession("faculty");
  return (
    <>
      <AppBar
        role="faculty"
        nav={[
          { href: "/faculty/cases", label: "Cases" },
          { href: "/faculty/case-sets", label: "Case sets" },
          { href: "/faculty/courses", label: "Courses" },
        ]}
      />
      {children}
    </>
  );
}
