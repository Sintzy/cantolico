// Mass pages depend on the viewer's session and on visibility that can change at any time.
export const dynamic = 'force-dynamic';

export default function MassesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
