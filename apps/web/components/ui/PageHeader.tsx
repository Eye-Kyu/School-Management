// One page-title shape. Settles the h1 split (86× text-2xl, 11× xl, 3× 3xl,
// 2× lg) on text-2xl, and puts page actions in a consistent spot.
//
// No back button by default: on a top-level page the sidebar is the way
// around, and a "back" that always goes to the dashboard is not back. Pass
// `back` only on detail pages, pointing at their list.

import BackButton from '@/components/BackButton';

export function PageHeader({
  title,
  description,
  back,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Detail pages only: the list this page belongs to. */
  back?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-4 min-w-0">
        {back && <BackButton href={back} />}
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {description && <p className="text-base text-slate-600 mt-1">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
