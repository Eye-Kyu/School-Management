import Link from 'next/link';
import type { ComponentProps } from 'react';

// The shared button. Settles the app's three-way radius split
// (rounded-md / -lg / -xl) on rounded-lg for controls, one disabled style,
// and a 40px minimum height (36px for size="sm") so it is a usable tap target.
//
//   <Button onClick={save}>Save</Button>
//   <Button variant="danger" size="sm">Delete</Button>
//   <Button href="/admin/setup" variant="secondary">See checklist</Button>

type Variant = 'primary' | 'secondary' | 'danger' | 'success' | 'ghost';
type Size = 'sm' | 'md';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-slate-900 text-white hover:bg-slate-700',
  secondary: 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  // Money in (fee payments): green, but dark enough for white text.
  success: 'bg-emerald-700 text-white hover:bg-emerald-800',
  ghost: 'text-slate-700 hover:bg-slate-100',
};

const SIZE: Record<Size, string> = {
  sm: 'min-h-9 px-3 text-sm',
  md: 'min-h-10 px-4 text-sm',
};

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', extra = '') {
  return [
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors',
    'disabled:opacity-50 disabled:cursor-not-allowed',
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900',
    VARIANT[variant],
    SIZE[size],
    extra,
  ].join(' ');
}

type Common = { variant?: Variant; size?: Size; className?: string };

type ButtonOnly = {
  href?: undefined;
  /**
   * Pending state for async actions: disables the button (so a slow
   * connection can't double-submit), marks it aria-busy, and swaps the label
   * for `loadingText` when given. The spinner is hidden for reduced-motion
   * users, because base.css's global reduced-motion rule freezes animations
   * and a frozen spinner reads as "stuck"; the label change still says it.
   */
  loading?: boolean;
  loadingText?: React.ReactNode;
} & ComponentProps<'button'>;

export function Button(
  props: Common & (ButtonOnly | ({ href: string } & Omit<ComponentProps<typeof Link>, 'href'>)),
) {
  const { variant, size, className, ...rest } = props;
  const cls = buttonClass(variant, size, className);
  if ('href' in rest && rest.href !== undefined) {
    return <Link {...(rest as ComponentProps<typeof Link>)} className={cls} />;
  }
  const { type = 'button', loading = false, loadingText, disabled, children, ...buttonProps } = rest as ButtonOnly;
  return (
    <button
      type={type}
      {...buttonProps}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cls}
    >
      {loading && (
        <svg className="w-4 h-4 animate-spin motion-reduce:hidden" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}
