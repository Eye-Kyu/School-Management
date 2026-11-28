import { createClient } from '@/lib/supabase/server';
import { serverApiFetch } from '@/lib/api/server';
import BackButton from '@/components/BackButton';
import NotificationsView from './NotificationsView';
import type { DashboardFeedResponse } from '@/lib/dashboardFeed/types';

export default async function NotificationsPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const feed = await serverApiFetch<DashboardFeedResponse>('/dashboard-feed');

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-4">
        <BackButton href="/" />
        {/* Unread/read counts live in NotificationsView, which re-renders
            as items are read; a server-rendered count here would go stale. */}
        <h1 className="text-2xl font-semibold">Notifications</h1>
      </div>

      <NotificationsView initialFeed={feed} />
    </div>
  );
}
