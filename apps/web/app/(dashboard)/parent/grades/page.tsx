import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import BackButton from '@/components/BackButton';
import { pickActiveChild } from '@/lib/parent/activeChild';
import { getSavedChildId } from '@/lib/parent/getActiveChildId';
import { TableScroll } from '@/components/ui/TableScroll';

export default async function ParentGradesPage({
  searchParams,
}: {
  searchParams: { termId?: string; studentId?: string };
}) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: userRow } = await supabase
    .from('users')
    .select('id')
    .eq('auth_id', user.id)
    .maybeSingle();

  const { data: guardianLinks } = userRow
    ? await supabase
        .from('guardians')
        .select('student:students!inner(id, admission_no, user:users!inner(full_name))')
        .eq('user_id', userRow.id)
    : { data: [] };

  const students = (guardianLinks ?? []).map((g: any) => g.student).filter(Boolean);

  const { data: currentTerm } = await supabase
    .from('terms')
    .select('id, name')
    .eq('is_current', true)
    .maybeSingle();

  const { data: terms } = await supabase
    .from('terms')
    .select('id, name')
    .order('start_date', { ascending: false });

  const termId = searchParams.termId ?? currentTerm?.id ?? null;
  const activeStudent = pickActiveChild<any>(students, [searchParams.studentId, getSavedChildId()]);
  const activeStudentId: string | null = activeStudent?.id ?? null;

  let scores: any[] = [];
  if (activeStudentId && termId) {
    const { data } = await supabase
      .from('grades')
      .select('id, marks_obtained:score, comments:comment, assessment:assessments!inner(id, name, max_marks, assessment_date, source_type, source_id, term:terms(id, name), subject:subjects(id, name, code), class:classes(name))')
      .eq('student_id', activeStudentId)
      .eq('assessments.term_id', termId)
      .order('created_at', { ascending: false });
    scores = data ?? [];

    const homeworkIds = scores
      .map((r) => r.assessment as any)
      .filter((a) => a?.source_type === 'HOMEWORK' && a?.source_id)
      .map((a) => a.source_id as string);
    const quizIds = scores
      .map((r) => r.assessment as any)
      .filter((a) => a?.source_type === 'QUIZ' && a?.source_id)
      .map((a) => a.source_id as string);

    const [{ data: homeworkTitles }, { data: quizTitles }] = await Promise.all([
      homeworkIds.length > 0
        ? supabase.from('homework_assignments').select('id, title').in('id', homeworkIds)
        : Promise.resolve({ data: [] as { id: string; title: string }[] }),
      quizIds.length > 0
        ? supabase.from('quizzes').select('id, title').in('id', quizIds)
        : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    ]);
    const homeworkTitleMap = Object.fromEntries((homeworkTitles ?? []).map((h) => [h.id, h.title]));
    const quizTitleMap = Object.fromEntries((quizTitles ?? []).map((q) => [q.id, q.title]));

    scores = scores.map((row) => {
      const a = row.assessment as any;
      const sourceLabel =
        a?.source_type === 'HOMEWORK' ? homeworkTitleMap[a.source_id]
        : a?.source_type === 'QUIZ' ? quizTitleMap[a.source_id]
        : null;
      return { ...row, sourceLabel };
    });
  }

  // Group by subject
  const bySubject: Record<string, { subjectName: string; subjectCode: string; rows: any[] }> = {};
  for (const row of scores) {
    const assessment = row.assessment as any;
    const subject = assessment?.subject;
    if (!subject) continue;
    let entry = bySubject[subject.id];
    if (!entry) {
      entry = { subjectName: subject.name, subjectCode: subject.code, rows: [] };
      bySubject[subject.id] = entry;
    }
    entry.rows.push(row);
  }

  const selectedTermName = (terms ?? []).find((t: any) => t.id === termId)?.name ?? 'this term';
  const childName = (activeStudent?.user as any)?.full_name ?? 'your child';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <BackButton href="/parent" />
        <div>
          <h1 className="text-2xl font-semibold">Grades</h1>
          <p className="text-base sm:text-sm text-slate-500 mt-0.5">{childName}'s results for {selectedTermName}.</p>
        </div>
      </div>

      {students.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-12 text-center text-base sm:text-sm text-slate-400">
          No students linked to your account.
        </div>
      ) : (
        <>
          {/* Which child: the top-bar ChildSwitcher, shared with the other per-child pages. */}

          {/* Term filter + report card link */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {(terms ?? []).length > 1 && (
              <div className="flex gap-2 flex-wrap">
                {(terms ?? []).map((t: any) => (
                  <a
                    key={t.id}
                    href={`/parent/grades?termId=${t.id}${activeStudentId ? `&studentId=${activeStudentId}` : ''}`}
                    className={`text-sm rounded-full px-3 py-1 font-medium transition-colors ${
                      t.id === termId
                        ? 'bg-slate-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {t.name}
                  </a>
                ))}
              </div>
            )}
            {activeStudentId && termId && (
              <Link
                href={`/report-card/${activeStudentId}?termId=${termId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-violet-700 border border-violet-300 bg-violet-50 hover:bg-violet-100 rounded-lg px-4 py-1.5 transition-colors"
              >
                Print Report Card
              </Link>
            )}
          </div>

          {scores.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-12 text-center text-base sm:text-sm text-slate-400">
              No grades recorded for {selectedTermName} yet.
            </div>
          ) : (
            <div className="space-y-6">
              {Object.values(bySubject).map((group) => {
                const totalMarks = group.rows.reduce((s, r) => s + Number(r.marks_obtained ?? 0), 0);
                const totalMax = group.rows.reduce((s, r) => s + (r.assessment?.max_marks ?? 0), 0);
                const pct = totalMax > 0 ? Math.round((totalMarks / totalMax) * 100) : null;
                const pctColor =
                  pct == null ? 'text-slate-500'
                  : pct >= 75 ? 'text-emerald-600'
                  : pct >= 50 ? 'text-amber-600'
                  : 'text-rose-600';

                return (
                  <div key={group.subjectCode} className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                    <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-slate-800">{group.subjectName}</span>
                        <span className="ml-2 text-xs text-slate-400 font-mono">{group.subjectCode}</span>
                      </div>
                      {pct != null && (
                        <span className={`text-base sm:text-sm font-bold ${pctColor}`}>{pct}% overall</span>
                      )}
                    </div>
                    <GradeList rows={group.rows} />
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// One assessment's numbers, computed once for both layouts below.
function gradeRow(row: any) {
  const a = row.assessment;
  const m = row.marks_obtained;
  const p = m != null ? Math.round((Number(m) / a.max_marks) * 100) : null;
  const tone =
    p == null ? 'text-slate-500'
    : p >= 75 ? 'text-emerald-700'
    : p >= 50 ? 'text-amber-700'
    : 'text-rose-700';
  const date = a.assessment_date
    ? new Date(a.assessment_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;
  return { id: row.id as string, a, m, p, tone, date, sourceLabel: row.sourceLabel as string | undefined };
}

function SourceChip({ a, sourceLabel }: { a: any; sourceLabel?: string }) {
  if (a.source_type === 'DIRECT') return null;
  const cls = 'inline-block text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-full px-2 py-0.5 align-middle';
  return a.source_type === 'HOMEWORK' ? (
    <Link href="/parent/homework" className={`${cls} hover:bg-violet-100`}>
      Homework{sourceLabel ? `: ${sourceLabel}` : ''}
    </Link>
  ) : (
    <span className={cls}>Quiz{sourceLabel ? `: ${sourceLabel}` : ''}</span>
  );
}

// Phones: one card per assessment (name, date, mark and percentage), since a
// five-column table does not fit. From sm up: the table.
function GradeList({ rows }: { rows: any[] }) {
  const items = rows.map(gradeRow);
  return (
    <>
      <ul className="sm:hidden divide-y divide-slate-100">
        {items.map((r) => (
          <li key={r.id} className="px-5 py-3 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-base font-medium text-slate-800">{r.a.name}</p>
              <p className="text-sm text-slate-600 mt-0.5">{r.date ?? 'No date'}</p>
              {r.a.source_type !== 'DIRECT' && (
                <div className="mt-1.5"><SourceChip a={r.a} sourceLabel={r.sourceLabel} /></div>
              )}
            </div>
            <div className="text-right shrink-0">
              <p className={`text-lg font-semibold tabular ${r.tone}`}>{r.p != null ? `${r.p}%` : '—'}</p>
              <p className="text-sm text-slate-600 tabular">
                {r.m != null ? Number(r.m) : '—'} / {r.a.max_marks}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden sm:block">
        <TableScroll label="Grades">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="text-left px-5 py-2 font-medium text-slate-600 text-xs">Assessment</th>
                <th className="text-left px-5 py-2 font-medium text-slate-600 text-xs">Date</th>
                <th className="text-right px-5 py-2 font-medium text-slate-600 text-xs">Marks</th>
                <th className="text-right px-5 py-2 font-medium text-slate-600 text-xs">Out of</th>
                <th className="text-right px-5 py-2 font-medium text-slate-600 text-xs">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5 font-medium text-slate-700">
                    {r.a.name}
                    {r.a.source_type !== 'DIRECT' && <span className="ml-2"><SourceChip a={r.a} sourceLabel={r.sourceLabel} /></span>}
                  </td>
                  <td className="px-5 py-2.5 text-slate-600">{r.date ?? '—'}</td>
                  <td className="px-5 py-2.5 text-right font-semibold text-slate-800 tabular">{r.m != null ? Number(r.m) : '—'}</td>
                  <td className="px-5 py-2.5 text-right text-slate-600 tabular">{r.a.max_marks}</td>
                  <td className={`px-5 py-2.5 text-right font-semibold tabular ${r.tone}`}>{r.p != null ? `${r.p}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </div>
    </>
  );
}
