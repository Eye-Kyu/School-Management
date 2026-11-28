'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getCurrentUserRow } from '@/lib/supabase/currentUser';
import posthog from 'posthog-js';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { daysUntil } from '@/lib/forms/localDateTime';

type Slip = {
  id: string; title: string; description: string | null;
  audience: string; target_class_id: string | null;
  response_deadline: string | null; one_time_code: string;
};
type Student = { id: string; name: string; classId: string };

export default function PermissionSlipSigner({
  slips, students, signedSet: initialSigned, parentUserId,
}: {
  slips: Slip[];
  students: Student[];
  signedSet: string[];
  parentUserId: string;
}) {
  const supabase = createClient();
  const [signed, setSigned] = useState(new Set(initialSigned));
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [selectedStudent, setSelectedStudent] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});

  // Filter slips relevant to this parent's children
  const relevantSlips = slips.filter((s) => {
    if (s.audience === 'SCHOOL_WIDE') return true;
    if (s.audience === 'CLASS') return students.some((st) => st.classId === s.target_class_id);
    return true;
  });

  // Get students eligible for each slip
  function eligibleStudents(slip: Slip) {
    if (slip.audience === 'CLASS') return students.filter((st) => st.classId === slip.target_class_id);
    return students;
  }

  async function handleSign(slip: Slip) {
    // Same default the screen shows (the first ELIGIBLE child). This used
    // students[0], so with two children in different classes an untouched
    // picker signed the slip for the child it isn't for.
    const studentId = selectedStudent[slip.id] ?? eligibleStudents(slip)[0]?.id;
    if (!studentId) {
      setErrors((p) => ({ ...p, [slip.id]: 'None of your children is in the class this slip is for.' }));
      return;
    }

    const key = `${slip.id}:${studentId}`;
    const enteredCode = (codeInputs[slip.id] ?? '').trim().toUpperCase();
    if (!enteredCode) {
      setErrors((p) => ({ ...p, [slip.id]: 'Enter the code from the school, then press Sign.' }));
      document.getElementById(`slip-code-${slip.id}`)?.focus();
      return;
    }

    if (enteredCode !== slip.one_time_code.toUpperCase()) {
      setErrors((p) => ({ ...p, [slip.id]: 'That code doesn’t match this slip. Check it with the school or your child’s teacher.' }));
      return;
    }

    setLoading((p) => ({ ...p, [slip.id]: true }));
    setErrors((p) => ({ ...p, [slip.id]: '' }));

    const userRow = await getCurrentUserRow('school_id');
    const { error } = await supabase.from('permission_slip_responses').upsert({
      school_id: userRow?.school_id,
      slip_id: slip.id,
      student_id: studentId,
      parent_user_id: parentUserId,
      signed_at: new Date().toISOString(),
    }, { onConflict: 'slip_id,student_id' });

    if (error) {
      setErrors((p) => ({ ...p, [slip.id]: error.message }));
    } else {
      posthog.capture('permission_slip_signed', { audience: slip.audience });
      setSigned((p) => new Set([...p, key]));
      setCodeInputs((p) => ({ ...p, [slip.id]: '' }));
    }
    setLoading((p) => ({ ...p, [slip.id]: false }));
  }

  if (relevantSlips.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center text-base sm:text-sm text-slate-500">
        No permission slips available at the moment.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {relevantSlips.map((slip) => {
        const eligible = eligibleStudents(slip);
        const studentId = selectedStudent[slip.id] ?? eligible[0]?.id ?? '';
        const isSigned = signed.has(`${slip.id}:${studentId}`);
        // Calendar day: new Date('2026-12-01') is 03:00 that day here, so slips
        // "expired" early on their last day.
        const isExpired = !!slip.response_deadline && daysUntil(slip.response_deadline) < 0;

        return (
          <div key={slip.id} className={`bg-white border rounded-xl p-5 space-y-3 ${isSigned ? 'border-emerald-200' : 'border-slate-200'}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-800">{slip.title}</p>
                {slip.description && <p className="text-base sm:text-sm text-slate-500 mt-0.5">{slip.description}</p>}
                {slip.response_deadline && (
                  <p className={`text-xs mt-1 ${isExpired ? 'text-rose-700' : 'text-slate-600'}`}>
                    {isExpired ? 'Deadline passed: ' : 'Reply by '}{new Date(`${slip.response_deadline.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
                  </p>
                )}
              </div>
              {isSigned && (
                <span className="shrink-0 inline-flex items-center gap-1 text-xs bg-emerald-100 text-emerald-700 font-semibold px-2.5 py-1 rounded-full">
                  <Icon name="check" className="w-3.5 h-3.5" />Signed
                </span>
              )}
            </div>

            {!isSigned && !isExpired && (
              <div className="space-y-3 border-t border-slate-100 pt-3">
                {eligible.length > 1 && (
                  <div>
                    <label htmlFor={`slip-child-${slip.id}`} className="block text-sm font-medium text-slate-700 mb-1">Signing for</label>
                    <select id={`slip-child-${slip.id}`}
                      value={studentId}
                      onChange={(e) => setSelectedStudent((p) => ({ ...p, [slip.id]: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm"
                    >
                      {eligible.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label htmlFor={`slip-code-${slip.id}`} className="block text-sm font-medium text-slate-700 mb-1">
                    Enter the code provided by the school
                  </label>
                  <div className="flex gap-2">
                    <input id={`slip-code-${slip.id}`}
                      autoCapitalize="characters" autoComplete="off" spellCheck={false}
                      aria-invalid={errors[slip.id] ? true : undefined}
                      aria-describedby={errors[slip.id] ? `slip-err-${slip.id}` : undefined}
                      value={codeInputs[slip.id] ?? ''}
                      onChange={(e) => setCodeInputs((p) => ({ ...p, [slip.id]: e.target.value.toUpperCase() }))}
                      maxLength={8}
                      placeholder="e.g. AB3XY7"
                      className="flex-1 min-h-10 rounded-lg border border-slate-300 px-3 text-base sm:text-sm font-mono tracking-widest aria-[invalid=true]:border-rose-500"
                    />
                    <Button
                      onClick={() => handleSign(slip)}
                      loading={!!loading[slip.id]}
                      loadingText="Signing…"
                    >
                      Sign
                    </Button>
                  </div>
                  {errors[slip.id] && (
                    <p id={`slip-err-${slip.id}`} role="alert" className="text-sm text-rose-700 mt-1">{errors[slip.id]}</p>
                  )}
                </div>
              </div>
            )}

            {isExpired && !isSigned && (
              <p className="text-sm text-slate-500 border-t border-slate-100 pt-3">
                The deadline for this slip has passed.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
