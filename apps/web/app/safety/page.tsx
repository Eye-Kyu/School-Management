'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Icon } from '@/components/ui/Icon';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

// Skip static prerendering: see (auth)/reset-password/page.tsx for rationale.
export const dynamic = 'force-dynamic';

const MIN_MESSAGE = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LABELS = { schoolCode: 'School ID', message: 'What would you like to report?' };
const IDS = { schoolCode: 'safety-school', message: 'safety-message' };

export default function SafetyTipPage() {
  const supabase = createClient();
  const [message, setMessage] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const code = schoolCode.trim();
    const errs: FieldErrors = {};
    if (!code) errs.schoolCode = 'Enter your school ID. Your teacher or the school notice board has it.';
    else if (!UUID.test(code)) errs.schoolCode = 'That doesn’t look like a school ID. It is a long code like 8f4cc8a1-f620-420c-…; check it with your teacher.';
    const n = message.trim().length;
    if (n < MIN_MESSAGE) errs.message = n === 0 ? 'Tell us what happened or what worries you' : `Please add a little more detail (at least ${MIN_MESSAGE} characters)`;
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSubmitting(true);
    // Insert directly. This page used to read the school first, but the
    // schools table is only readable by that school's signed-in members, so
    // for an anonymous (signed-out) reporter the lookup always came back
    // empty and every report failed with "School not found". The insert
    // policy allows anyone, and the school_id foreign key rejects a wrong ID.
    const { error } = await supabase.from('safety_tips').insert({ school_id: code.toLowerCase(), message: message.trim() });
    setSubmitting(false);

    if (error) {
      if (error.code === '23503' || error.code === '22P02') {
        setErrors({ schoolCode: 'We couldn’t find a school with that ID. Check it with your teacher.' });
      } else {
        setServerError('Your report could not be sent. Please try again in a moment.');
      }
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div role="status" className="max-w-md w-full bg-white rounded-2xl p-8 text-center shadow-sm">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto mb-4"><Icon name="check" className="w-8 h-8" /></div>
          <h1 className="text-xl font-semibold text-slate-800">Report sent</h1>
          <p className="text-slate-600 mt-2 text-base sm:text-sm">Your anonymous report has gone to your school&apos;s safety staff. Thank you for speaking up.</p>
          <Button className="mt-6" onClick={() => { setDone(false); setMessage(''); }}>Send another report</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div>
          <div className="w-12 h-12 bg-amber-100 text-amber-800 rounded-xl flex items-center justify-center mb-4"><Icon name="shield" className="w-6 h-6" /></div>
          <h1 className="text-xl font-semibold text-slate-800">Anonymous safety report</h1>
          <p className="text-base sm:text-sm text-slate-600 mt-1">
            Report bullying, safety concerns, or anything that worries you. Your name is never recorded.
            It goes only to your school&apos;s head teacher and counsellor.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <Field id={IDS.schoolCode} label={LABELS.schoolCode} hint="Ask your teacher for the school ID." error={errors.schoolCode} required>
            {(p) => <input {...p} value={schoolCode} onChange={(e) => setSchoolCode(e.target.value)} autoCapitalize="none" autoComplete="off" spellCheck={false} className={`${inputClass} font-mono`} />}
          </Field>
          <Field id={IDS.message} label={LABELS.message} error={errors.message} required>
            {(p) => (
              <textarea {...p} value={message} onChange={(e) => setMessage(e.target.value)}
                rows={5} maxLength={2000} placeholder="Describe what happened or what you are worried about…"
                className={`${inputClass} resize-y`} />
            )}
          </Field>
          <Button type="submit" loading={submitting} loadingText="Sending…" className="w-full">Send anonymously</Button>
        </form>

        <p className="text-sm text-slate-600 text-center">No IP address or personal details are stored with this report.</p>
      </div>
    </main>
  );
}
