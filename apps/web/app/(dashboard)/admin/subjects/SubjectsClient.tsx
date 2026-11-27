'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { CreateSubjectInput } from '@school-manager/types';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';

const LABELS = { name: 'Name', code: 'Code' };
const IDS = { name: 'subject-name', code: 'subject-code' };

type SubjectRow = { id: string; name: string; code: string };

export default function SubjectsClient({ initialSubjects }: { initialSubjects: SubjectRow[] }) {
  const router = useRouter();
  const [subjects, setSubjects] = useState(initialSubjects);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const result = CreateSubjectInput.safeParse({ name: name.trim(), code: code.trim().toUpperCase() });
    if (!result.success) {
      setErrors(fieldErrors(result.error, {
        name: 'Enter the subject name, e.g. Mathematics',
        code: (i) => (i.code === 'invalid_string' ? 'Use only capital letters, numbers and _ (no spaces)' : i.code === 'too_big' ? 'Keep the code to 20 characters or fewer' : 'Enter a short code, e.g. MATH'),
      }));
      return;
    }
    setErrors({});

    setLoading(true);
    try {
      const created = await apiFetch<SubjectRow>('/subjects', {
        method: 'POST',
        body: JSON.stringify(result.data),
      });
      setSubjects((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setShowForm(false); setName(''); setCode('');
      toast.success(`${created.name} added`);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not add the subject. Please try again.');
    } finally { setLoading(false); }
  }

  const toast = useToast();
  const confirm = useConfirm();

  async function handleDelete(id: string) {
    if (!(await confirm({ title: 'Delete this subject?', body: 'Its existing timetable slots will be removed.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try {
      await apiFetch(`/subjects/${id}`, { method: 'DELETE' });
      setSubjects((prev) => prev.filter((s) => s.id !== id));
      router.refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed'); }
  }

  return (
    <div className="space-y-4">
      <button onClick={() => setShowForm((v) => !v)}
        className="bg-slate-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-700">
        {showForm ? 'Cancel' : '+ Add subject'}
      </button>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-md">
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.name} label={LABELS.name} error={errors.name} required>
              {(p) => <input {...p} value={name} onChange={(e) => setName(e.target.value)} placeholder="Mathematics" className={inputClass} />}
            </Field>
            <Field id={IDS.code} label={LABELS.code} hint="Capitals, numbers and _ only" error={errors.code} required>
              {(p) => <input {...p} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="MATH" autoCapitalize="characters" spellCheck={false} className={`${inputClass} uppercase`} />}
            </Field>
          </div>
          <Button type="submit" loading={loading} loadingText="Adding…">Add subject</Button>
        </form>
      )}

      {subjects.length === 0 ? (
        <p className="text-sm text-slate-500">No subjects yet.</p>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {subjects.map((s) => (
            <div key={s.id} className="flex items-center justify-between px-5 py-3">
              <div>
                <p className="font-medium text-sm">{s.name}</p>
                <p className="text-xs text-slate-500 font-mono">{s.code}</p>
              </div>
              <button onClick={() => handleDelete(s.id)}
                className="text-xs text-slate-400 hover:text-red-600 transition-colors">Delete</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
