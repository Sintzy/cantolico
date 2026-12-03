import { redirect } from "next/navigation";

import { getPageUser } from "@/lib/auth/page-guard";
import { hasRole } from "@/lib/auth/roles";

/** Suggestions are listed in the review queue for the team, and under "Os meus" for everyone else. */
export default async function SuggestionsPage() {
  const user = await getPageUser("/studio/suggestions");
  redirect(user && hasRole(user.role, "REVIEWER") ? "/studio/review?tab=sugestoes" : "/studio/mine?tab=sugestoes");
}
