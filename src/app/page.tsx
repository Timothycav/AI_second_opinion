import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/lib/server/auth/constants";
import { getSession, homePathForRole } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSession();
  if (session) redirect(homePathForRole(session.role));
  redirect(LOGIN_PATH);
}
