import { buildMetadata } from "@/lib/seo";
import { requirePageRole } from "@/lib/auth/page-guard";

export const metadata = buildMetadata({
  title: "Studio | Revisão",
  description: "Revisar e aprovar submissões de cânticos católicos.",
  path: "/studio/review",
  index: false,
});

export default async function ReviewLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole("REVIEWER", "/studio/review");
  return children;
}
