import { requireSession } from "@/lib/server/auth/session";
import { AppBar } from "@/app/_components/AppBar";

export const dynamic = "force-dynamic";

export default async function FacultyLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession("faculty");
  const nav = [
    { href: "/faculty/cases", label: "Cases" },
    { href: "/faculty/scribe", label: "Scribe" },
    { href: "/faculty/case-sets", label: "Case sets" },
    { href: "/faculty/courses", label: "Courses" },
  ];
  if (session.isResearcher) {
    nav.push({ href: "/faculty/research", label: "Research" });
  }
  return (
    <>
      <AppBar role="faculty" nav={nav} />
      {children}
    </>
  );
}
