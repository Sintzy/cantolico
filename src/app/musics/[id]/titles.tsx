export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-lg font-semibold tracking-wide">
      <span className="border-b-2 border-rose-700 pb-1">{children}</span>
    </h2>
  );
}

export function SidebarTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="uppercase text-xs tracking-widest text-stone-500 font-semibold">
      <span className="border-b border-stone-200 pb-1">{children}</span>
    </h2>
  );
}
