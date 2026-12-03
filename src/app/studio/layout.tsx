import { MissingAccount } from "@/components/studio/MissingAccount";
import { StudioShell } from "@/components/studio/StudioShell";
import { getPageUser } from "@/lib/auth/page-guard";
import { hasRole } from "@/lib/auth/roles";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Cantólico Studio",
  description: "Criar, editar e melhorar cânticos.",
  path: "/studio",
  index: false,
});

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const user = await getPageUser("/studio");
  if (!user) return <MissingAccount />;
  return <StudioShell isReviewer={hasRole(user.role, "REVIEWER")}>{children}</StudioShell>;
}
