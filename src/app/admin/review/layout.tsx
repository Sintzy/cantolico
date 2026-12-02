import { buildMetadata } from "@/lib/seo";
import { requirePageRole } from "@/lib/auth/page-guard";

export const metadata = buildMetadata({
  title: "Admin | Revisão",
  description: "Revisar e aprovar submissões de cânticos católicos.",
  path: "/admin/review",
  index: false,
});

export default async function ReviewLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole("REVIEWER", "/admin/review");
  return children;
}
