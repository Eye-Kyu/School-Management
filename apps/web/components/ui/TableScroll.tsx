// Wraps a <table> so a wide table scrolls sideways inside its card on a
// phone, instead of pushing the whole page wider than the screen. The region
// is focusable and named, so keyboard users can scroll it too (WCAG
// "scrollable region must be keyboard accessible").
//
//   <TableScroll label="Fee balances"><table>…</table></TableScroll>

export function TableScroll({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto overscroll-x-contain focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900 print:overflow-visible"
    >
      {children}
    </div>
  );
}
