'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { DASHBOARD_FEED_QUERY_KEY, DASHBOARD_FEED_UNREAD_COUNT_QUERY_KEY } from '@/lib/hooks/useDashboardFeed';
import { Icon } from '@/components/ui/Icon';
import { useToast } from '@/components/ui/Feedback';

export default function AcknowledgeButton({ id }: { id: string }) {
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const queryClient = useQueryClient();
  const toast = useToast();

  if (done) {
    return <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium"><Icon name="check" className="w-3.5 h-3.5" />Acknowledged</span>;
  }

  return (
    <button
      onClick={async () => {
        setLoading(true);
        try {
          await apiFetch(`/notifications/${id}/acknowledge`, { method: 'PATCH' });
        } catch (err) {
          // Was .catch(() => {}) followed by "Acknowledged" regardless.
          toast.error(`Could not acknowledge: ${err instanceof Error ? err.message : 'unknown error'}`);
          setLoading(false);
          return;
        }
        // Bug 2 fix (exploration-bugs Phase 1 audit): acknowledge() writes
        // both acknowledged_at and is_read on the backend — a different
        // write than the shared markRead endpoint's is_read-only update —
        // so this can't just switch to useMarkFeedItemsRead without losing
        // the acknowledged_at persistence. Still needs to invalidate the
        // same shared feed/unread-count cache the badge reads from, which
        // this call never did before.
        queryClient.invalidateQueries({ queryKey: DASHBOARD_FEED_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: DASHBOARD_FEED_UNREAD_COUNT_QUERY_KEY });
        setDone(true);
        setLoading(false);
      }}
      disabled={loading}
      aria-busy={loading || undefined}
      className="min-h-9 text-xs border border-slate-300 text-slate-700 px-3 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
    >
      {loading ? 'Saving…' : 'Acknowledge'}
    </button>
  );
}
