'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ACTIVE_CHILD_COOKIE } from '@/lib/parent/activeChild';

export type SwitcherChild = { id: string; name: string };

/**
 * Top-bar picker for parents with more than one child. Saves the choice in a
 * cookie so every per-child page shows the same child, then re-renders the
 * current page. Drops any ?studentId= from the URL, since that would
 * otherwise override the new choice.
 */
export default function ChildSwitcher({
  items,
  activeId,
}: {
  items: SwitcherChild[];
  activeId: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get('studentId');
  const initial = items.some((c) => c.id === fromUrl) ? fromUrl : activeId;
  const [value, setValue] = useState(initial ?? items[0]?.id ?? '');

  useEffect(() => {
    if (initial) setValue(initial);
  }, [initial]);

  if (items.length < 2) return null;

  function onChange(id: string) {
    setValue(id);
    document.cookie = `${ACTIVE_CHILD_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
    const params = new URLSearchParams(searchParams.toString());
    params.delete('studentId');
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
    router.refresh();
  }

  return (
    <label className="flex items-center gap-2 min-w-0">
      <span className="text-sm text-slate-600 hidden md:inline">Showing</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Choose which child to show"
        className="h-9 max-w-[9.5rem] sm:max-w-[14rem] truncate rounded-shell border border-slate-300 bg-white px-2 text-sm font-medium text-slate-800"
      >
        {items.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
    </label>
  );
}
