import { PublicFooter } from "@/app/_components/PublicFooter";
import { PublicNav } from "@/app/_components/PublicNav";

/**
 * Shell for unauthenticated marketing pages: /, /for-faculty, /for-students,
 * /waitlist, /waitlist/thanks. Keeps the appbar and footer consistent across
 * the surface so the "Fictional cases" banner reinforces top and bottom.
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white">
      <PublicNav />
      {children}
      <PublicFooter />
    </div>
  );
}
