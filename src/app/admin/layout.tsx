import { buildMetadata } from "@/lib/seo";
import { requirePageRole } from "@/lib/auth/page-guard";

export const metadata = buildMetadata({
  title: "Admin",
  description: "Área administrativa do Cantólico.",
  path: "/admin",
  index: false,
});

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole("REVIEWER", "/admin");
  return children;
}
