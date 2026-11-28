import { createClient } from '@/lib/supabase/server';
import BackButton from '@/components/BackButton';
import { TableScroll } from '@/components/ui/TableScroll';

export default async function StudentGradesPage({
  searchParams,
}: {
  searchParams: { termId?: string };
}) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: userRow } = await supabase
    .from('users')
    .select('id')
    .eq('auth_id', user.id)
    .maybeSingle();

  const { data: student } = await supabase
    .from('students')
    .select('id, current_class_id')
    .eq('user_id', userRow?.id ?? '')
    .maybeSingle();

  const { data: terms } = await supabase
    .from('terms')
    .select('id, name, is_current')
    .order('start_date', { ascending: false });

  const currentTermId = searchParams.termId
    ?? (terms ?? []).find((t) => t.is_current)?.id
    ?? (terms ?? [])[0]?.id;

  // Load grades via assessments
  let gradeRows: any[] = [];
  if (student && currentTermId) {
    const { data: assessments } = await supabase
      .from('assessments')
      .select('id, name, max_marks, assessment_date, source_type, source_id, subject:subjects(id, name)')
      .eq('class_id', student.current_class_id ?? '')
      .eq('term_id', currentTermId);

    const assessmentIds = (assessments ?? []).map((a) => a.id);
    if (assessmentIds.length > 0) {
      const { data: grades } = await supabase
        .from('grades')
        .select('assessment_id, score, comment')
        .eq('student_id', student.id)
        .in('assessment_id', assessmentIds);

      const gradeMap = Object.fromEntries(
        (grades ?? []).map((g) => [g.assessment_id, g]),
      );

      const homeworkIds = (assessments ?? [])
        .filter((a) => a.source_type === 'HOMEWORK' && a.source_id)
        .map((a) => a.source_id as string);
      const quizIds = (assessments ?? [])
        .filter((a) => a.source_type === 'QUIZ' && a.source_id)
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

      gradeRows = (assessments ?? []).map((a) => ({
        ...a,
        grade: gradeMap[a.id] ?? null,
        sourceLabel:
          a.source_type === 'HOMEWORK' ? homeworkTitleMap[a.source_id as string]
          : a.source_type === 'QUIZ' ? quizTitleMap[a.source_id as string]
          : null,
      }));
    }
  }

  // Group by subject
  type SubjectGroup = { name: string; rows: any[] };
  const bySubject: Record<string, SubjectGroup> = {};
  for (const row of gradeRows) {
    const sub = row.subject as { id: string; name: string } | null;
    if (!sub) continue;
    (bySubject[sub.id] ??= { name: sub.name, rows: [] }).rows.push(row);
  }

  function average(rows: any[]) {
    const scored = rows.filter((r) => r.grade?.score != null);
    if (!scored.length) return null;
    const pctSum = scored.reduce((s: number, r: any) => s + (r.grade.score / r.max_marks) * 100, 0);
    return (pctSum / scored.length).toFixed(1);
  }

  const selectedTermName = (terms ?? []).find((t) => t.id === currentTermId)?.name ?? 'this term';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <BackButton href="/student" />
        <div>
          <h1 className="text-2xl font-semibold">My grades</h1>
          <p className="text-base sm:text-sm text-slate-500 mt-0.5">Assessment results for {selectedTermName}.</p>
        </div>
      </div>

      {/* Term selector + report card link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {student && currentTermId && (
          <a href={`/print/report-card/${student.id}?termId=${currentTermId}`} target="_blank" rel="noopener noreferrer"
            className="text-sm font-medium text-violet-700 border border-violet-300 bg-violet-50 hover:bg-violet-100 rounded-lg px-4 py-1.5 transition-colors">
            Print report card
          </a>
        )}
      </div>

      {/* Term selector */}
      {(terms ?? []).length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {(terms ?? []).map((t) => (
            <a key={t.id} href={`/student/grades?termId=${t.id}`}
              className={`text-sm rounded-full px-3 py-1 font-medium transition-colors ${
                t.id === currentTermId ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}>
              {t.name}
            </a>
          ))}
        </div>
      )}

      {gradeRows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-12 text-center text-base sm:text-sm text-slate-500">
          No grades recorded for {selectedTermName} yet.
        </div>
      ) : (
        <div className="space-y-5">
          {Object.entries(bySubject).map(([, group]) => {
            const avg = average(group.rows);
            return (
              <div key={group.name} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="font-semibold text-slate-800">{group.name}</h2>
                  {avg && (
                    <span className={`text-sm font-semibold px-2.5 py-0.5 rounded-full ${
                      parseFloat(avg) >= 70 ? 'bg-emerald-100 text-emerald-700'
                      : parseFloat(avg) >= 50 ? 'bg-amber-100 text-amber-700'
                      : 'bg-rose-100 text-rose-600'
                    }`}>
                      {avg}%
                    </span>
                  )}
                </div>
                <StudentGradeList rows={group.rows} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// One result's numbers, computed once for both layouts below.
function studentGradeRow(row: any) {
  const score = row.grade?.score;
  const pct = typeof score === 'number' ? ((score / row.max_marks) * 100).toFixed(1) : null;
  const tone = pct === null ? 'text-slate-500'
    : parseFloat(pct) >= 70 ? 'text-emerald-700 font-semibold'
    : parseFloat(pct) >= 50 ? 'text-amber-700 font-semibold'
    : 'text-rose-700 font-semibold';
  const sourceHref =
    row.source_type === 'HOMEWORK' ? '/student/homework'
    : row.source_type === 'QUIZ' && row.source_id ? `/student/quizzes/${row.source_id}`
    : null;
  return { row, score, pct, tone, sourceHref, comment: (row.grade?.comment as string | null) ?? '' };
}

function StudentSourceChip({ row, href }: { row: any; href: string | null }) {
  if (row.source_type === 'DIRECT') return null;
  const cls = 'inline-block text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-full px-2 py-0.5 align-middle';
  const label = `${row.source_type === 'HOMEWORK' ? 'Homework' : 'Quiz'}${row.sourceLabel ? `: ${row.sourceLabel}` : ''}`;
  return href ? <a href={href} className={`${cls} hover:bg-violet-100`}>{label}</a> : <span className={cls}>{label}</span>;
}

// Phones: one card per result, including the teacher's comment (the table
// used to hide the Comment column below sm, so phone users never saw it).
function StudentGradeList({ rows }: { rows: any[] }) {
  const items = rows.map(studentGradeRow);
  return (
    <>
      <ul className="sm:hidden">
        {items.map(({ row, score, pct, tone, sourceHref, comment }) => (
          <li key={row.id} className="border-t border-slate-100 px-5 py-3">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-base font-medium text-slate-800">{row.name}</p>
                {row.source_type !== 'DIRECT' && (
                  <div className="mt-1.5"><StudentSourceChip row={row} href={sourceHref} /></div>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className={`text-lg tabular ${tone}`}>{pct ? `${pct}%` : '—'}</p>
                <p className="text-sm text-slate-600 tabular">{typeof score === 'number' ? `${score} / ${row.max_marks}` : 'Not marked'}</p>
              </div>
            </div>
            {comment && <p className="mt-2 text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-2">{comment}</p>}
          </li>
        ))}
      </ul>
      <div className="hidden sm:block">
        <TableScroll label="Grades">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs">
              <tr>
                <th className="px-5 py-2 text-left font-medium">Assessment</th>
                <th className="px-4 py-2 text-center font-medium">Score</th>
                <th className="px-4 py-2 text-center font-medium">%</th>
                <th className="px-5 py-2 text-left font-medium">Comment</th>
              </tr>
            </thead>
            <tbody>
              {items.map(({ row, score, pct, tone, sourceHref, comment }) => (
                <tr key={row.id} className="border-t border-slate-100">
                  <td className="px-5 py-2.5 text-slate-800">
                    {row.name}
                    {row.source_type !== 'DIRECT' && <span className="ml-2"><StudentSourceChip row={row} href={sourceHref} /></span>}
                  </td>
                  <td className="px-4 py-2.5 text-center tabular">{typeof score === 'number' ? `${score} / ${row.max_marks}` : '—'}</td>
                  <td className={`px-4 py-2.5 text-center tabular ${tone}`}>{pct ? `${pct}%` : '—'}</td>
                  <td className="px-5 py-2.5 text-slate-600 text-xs">{comment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </div>
    </>
  );
}
