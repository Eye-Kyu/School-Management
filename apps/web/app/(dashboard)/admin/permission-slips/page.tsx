'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import BackButton from '@/components/BackButton';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';
import { PermissionSlipForm, SlipList, SLIP_FIELDS, type Slip } from '@/components/PermissionSlipForm';

export default function PermissionSlipsPage() {
  const supabase = createClient();
  const toast = useToast();
  const [slips, setSlips] = useState<Slip[] | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    supabase.from('permission_slips').select(SLIP_FIELDS).order('created_at', { ascending: false })
      .then(({ data }) => setSlips((data ?? []) as Slip[]));
    supabase.from('classes').select('id, name').eq('is_active', true).order('name')
      .then(({ data }) => setClasses(data ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <BackButton href="/admin" />
        <div>
          <h1 className="text-2xl font-semibold">Permission slips</h1>
          <p className="text-sm text-slate-600 mt-0.5">Parents sign slips with a one-time code.</p>
        </div>
      </div>

      <div className="flex justify-end">
        <Button variant={showForm ? 'secondary' : 'primary'} aria-expanded={showForm} onClick={() => setShowForm((v) => !v)}>
          {showForm ? 'Cancel' : 'New slip'}
        </Button>
      </div>

      {showForm && (
        <PermissionSlipForm
          classes={classes}
          onCancel={() => setShowForm(false)}
          onCreated={(slip) => {
            setSlips((p) => [slip, ...(p ?? [])]);
            setShowForm(false);
            toast.success(`Slip created. Signing code ${slip.one_time_code}`);
          }}
        />
      )}

      {slips === null
        ? <p className="text-sm text-slate-600">Loading…</p>
        : <SlipList slips={slips} empty="No permission slips yet." />}
    </div>
  );
}
