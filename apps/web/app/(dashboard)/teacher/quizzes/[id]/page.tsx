import { createClient } from '@/lib/supabase/server';
import { notFound } from 'next/navigation';
import BackButton from '@/components/BackButton';
import QuizBuilderClient from './QuizBuilderClient';
import AttachedDocumentsSection from '@/components/documents/AttachedDocumentsSection';

export default async function QuizBuilderPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: quiz } = await supabase
    .from('quizzes')
    .select('id, title, is_published, time_limit_mins, shuffle_questions, shuffle_options, created_by_id, class:classes(id, name), subject:subjects(name)')
    .eq('id', params.id)
    .maybeSingle();

  if (!quiz) notFound();

  const { data: userRow } = user
    ? await supabase.from('users').select('id, role').eq('auth_id', user.id).maybeSingle()
    : { data: null };
  const canManage = userRow?.role === 'ADMIN' || userRow?.id === quiz.created_by_id;

  // SA-31: the answer key is no longer selectable through PostgREST. Staff
  // read it via the quiz_answer_keys() accessor and it is merged in here.
  const { data: rawQuestions } = await supabase
    .from('quiz_questions')
    .select('id, position, kind, body, options, points')
    .eq('quiz_id', params.id)
    .order('position');
  const { data: keys } = await supabase.rpc('quiz_answer_keys', { p_quiz_id: params.id });
  const keyMap = new Map(((keys ?? []) as Array<{ question_id: string; correct_option_id: string | null }>).map((k) => [k.question_id, k.correct_option_id]));
  const questions = (rawQuestions ?? []).map((q) => ({ ...q, correct_option_id: keyMap.get(q.id) ?? null }));

  const { data: attempts } = await supabase
    .from('quiz_attempts')
    .select('id, student_id, submitted_at, score, max_score, tab_blur_count, answers, student:students!student_id(user:users!user_id(full_name))')
    .eq('quiz_id', params.id)
    .not('submitted_at', 'is', null)
    .order('submitted_at', { ascending: false });

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <BackButton href="/teacher/quizzes" />
        <div>
          <h1 className="text-2xl font-semibold">{quiz.title}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {(quiz.class as any)?.name}
            {(quiz.subject as any)?.name ? ` · ${(quiz.subject as any).name}` : ''}
            {quiz.time_limit_mins ? ` · ${quiz.time_limit_mins} min` : ''}
          </p>
        </div>
      </div>
      <QuizBuilderClient
        quiz={quiz as any}
        initialQuestions={(questions ?? []) as any[]}
        attempts={(attempts ?? []) as any[]}
      />

      <AttachedDocumentsSection scopeSubtype="QUIZ" scopeId={params.id} canManage={canManage} />
    </div>
  );
}
