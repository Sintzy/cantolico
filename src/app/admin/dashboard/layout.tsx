import { buildMetadata } from "@/lib/seo";
import { requirePageRole } from "@/lib/auth/page-guard";

export const metadata = buildMetadata({
  title: "Admin | Dashboard",
  description: "Dashboard de administração do Cantólico.",
  path: "/admin/dashboard",
  index: false,
});

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole("ADMIN", "/admin/dashboard");
  return children;
}
