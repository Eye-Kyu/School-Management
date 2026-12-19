'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { CreateParentInput } from '@school-manager/types';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { TableScroll } from '@/components/ui/TableScroll';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { fieldErrors, type FieldErrors } from '@/lib/forms/fieldErrors';
import { normalizePhone, PHONE_HINT } from '@/lib/forms/phone';
import { InviteNotice, ResendInviteButton, type InviteResult } from '@/components/admin/InviteNotice';

type Child = { admissionNo: string; studentName: string; relationship: string };
type Parent = { userId: string; fullName: string; email: string | null; phone: string | null; children: Child[] };
type StudentOption = { id: string; admission_no: string; user: { full_name: string } };
type Relationship = 'MOTHER' | 'FATHER' | 'GUARDIAN' | 'OTHER';

const LABELS = {
  fullName: 'Full name', email: 'Email', phone: 'Phone', childAdmissionNos: 'Children', relationship: 'Relationship',
};
const IDS = {
  fullName: 'parent-name', email: 'parent-email', phone: 'parent-phone', childAdmissionNos: 'parent-child-search', relationship: 'parent-relationship',
};
const MAX_MATCHES = 8;

interface Props {
  initialParents: Parent[];
  students: StudentOption[];
}

export default function ParentsClient({ initialParents, students }: Props) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [parents, setParents] = useState(initialParents);
  const [showForm, setShowForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [children, setChildren] = useState<StudentOption[]>([]);
  const [query, setQuery] = useState('');
  const [relationship, setRelationship] = useState<Relationship>('GUARDIAN');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [inviteFor, setInviteFor] = useState<{ name: string; invite: InviteResult | null } | null>(null);

  // Was: type admission numbers comma-separated while reading a one-line list
  // of every enrolled student. Now search by name or admission number and pick.
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const picked = new Set(children.map((c) => c.id));
    return students
      .filter((s) => !picked.has(s.id))
      .filter((s) => s.user.full_name.toLowerCase().includes(q) || s.admission_no.toLowerCase().includes(q))
      .slice(0, MAX_MATCHES);
  }, [query, students, children]);

  function addChild(s: StudentOption) {
    setChildren((prev) => [...prev, s]);
    setQuery('');
    setErrors((e) => { const { childAdmissionNos: _, ...rest } = e; return rest; });
    document.getElementById(IDS.childAdmissionNos)?.focus();
  }

  function resetForm() {
    setFullName(''); setEmail(''); setPhone(''); setChildren([]); setQuery('');
    setRelationship('GUARDIAN'); setErrors({}); setServerError(null);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const parsed = CreateParentInput.safeParse({
      fullName: fullName.trim(),
      email: email.trim() || undefined,
      phone: normalizePhone(phone) || undefined,
      childAdmissionNos: children.map((c) => c.admission_no),
      relationship,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error, {
        fullName: 'Enter the parent’s full name (at least 2 characters)',
        email: 'Enter a valid email address, e.g. name@example.com',
        phone: `Enter a valid phone number, ${PHONE_HINT}`,
        childAdmissionNos: 'Choose at least one child: search by name or admission number',
      }));
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      const res = await apiFetch<{ userId: string; invite: InviteResult | null }>('/guardians', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setInviteFor({ name: parsed.data.fullName, invite: res.invite });
      toast.success(`${parsed.data.fullName} added`);
      resetForm();
      setShowForm(false);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not add the parent. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRemove(userId: string, name: string) {
    if (!(await confirm({ title: `Remove ${name}?`, body: 'They will no longer be able to sign in.', confirmLabel: 'Remove', tone: 'danger' }))) return;
    try {
      await apiFetch(`/guardians/${userId}`, { method: 'DELETE' });
      setParents((prev) => prev.filter((p) => p.userId !== userId));
      toast.success(`${name} removed`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove the parent');
    }
  }

  return (
    <div className="space-y-4">
      {inviteFor && (
        <InviteNotice name={inviteFor.name} invite={inviteFor.invite} onDismiss={() => setInviteFor(null)} />
      )}

      <div className="flex justify-end">
        <Button
          variant={showForm ? 'secondary' : 'primary'}
          aria-expanded={showForm}
          onClick={() => { setShowForm((v) => !v); resetForm(); }}
        >
          {showForm ? 'Cancel' : 'Add parent'}
        </Button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 max-w-xl">
          <h3 className="text-base font-semibold text-slate-800">New parent account</h3>
          <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />

          <Field id={IDS.fullName} label={LABELS.fullName} error={errors.fullName} required>
            {(p) => <input {...p} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" className={inputClass} />}
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id={IDS.phone} label={`${LABELS.phone} (optional)`} hint={PHONE_HINT} error={errors.phone}>
              {(p) => <input {...p} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />}
            </Field>
            <Field id={IDS.email} label={`${LABELS.email} (optional)`} error={errors.email}>
              {(p) => <input {...p} type="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />}
            </Field>
          </div>

          <div className="space-y-2">
            <Field
              id={IDS.childAdmissionNos}
              label={LABELS.childAdmissionNos}
              hint="Search by name or admission number, then choose. Add each of their children."
              error={errors.childAdmissionNos}
              required
            >
              {(p) => (
                <input
                  {...p}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter picks the only match instead of submitting the form.
                    if (e.key === 'Enter' && query.trim()) {
                      e.preventDefault();
                      if (matches.length === 1) addChild(matches[0]!);
                    }
                  }}
                  autoComplete="off"
                  aria-controls="parent-child-matches"
                  className={inputClass}
                />
              )}
            </Field>

            {query.trim() && (
              <ul id="parent-child-matches" aria-label="Matching students" className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {matches.length === 0 ? (
                  <li className="px-3 py-2 text-sm text-slate-600">No student matches “{query.trim()}”.</li>
                ) : matches.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => addChild(s)}
                      className="w-full min-h-10 flex items-center justify-between gap-3 px-3 py-2 text-left text-base sm:text-sm hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none"
                    >
                      <span className="text-slate-900">{s.user.full_name}</span>
                      <span className="text-slate-600 tabular-nums">{s.admission_no}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {children.length > 0 && (
              <ul aria-label="Chosen children" className="flex flex-wrap gap-2">
                {children.map((c) => (
                  <li key={c.id} className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 pl-3 pr-1 text-sm text-slate-800">
                    {c.user.full_name} <span className="text-slate-600">({c.admission_no})</span>
                    <button
                      type="button"
                      onClick={() => setChildren((prev) => prev.filter((x) => x.id !== c.id))}
                      aria-label={`Remove ${c.user.full_name}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                    >
                      <Icon name="x" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Field id={IDS.relationship} label={LABELS.relationship} error={errors.relationship}>
            {(p) => (
              <select {...p} value={relationship} onChange={(e) => setRelationship(e.target.value as Relationship)} className={`${inputClass} sm:w-1/2`}>
                <option value="MOTHER">Mother</option>
                <option value="FATHER">Father</option>
                <option value="GUARDIAN">Guardian</option>
                <option value="OTHER">Other</option>
              </select>
            )}
          </Field>

          <Button type="submit" loading={loading} loadingText="Creating…" className="w-full sm:w-auto">
            Create parent account
          </Button>
        </form>
      )}

      {parents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-10 text-center text-sm text-slate-600">
          No parent accounts yet. Add the first parent above.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <TableScroll label="Parents">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">Parent</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">Contact</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">Children</th>
                  <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parents.map((p) => (
                  <tr key={p.userId} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-800">{p.fullName}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs">
                      {p.email && <div>{p.email}</div>}
                      {p.phone && <div>{p.phone}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {p.children.map((c, i) => (
                          <span key={i} className="text-xs bg-pink-50 text-pink-800 border border-pink-100 rounded-full px-2 py-0.5">
                            {c.studentName} <span className="text-pink-700">({c.admissionNo})</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <ResendInviteButton userId={p.userId}
                        onResult={(invite) => setInviteFor({ name: p.fullName, invite })} />
                      <button
                        onClick={() => handleRemove(p.userId, p.fullName)}
                        aria-label={`Remove ${p.fullName}`}
                        className="text-xs text-rose-700 hover:text-rose-900 transition-colors"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </div>
  );
}
