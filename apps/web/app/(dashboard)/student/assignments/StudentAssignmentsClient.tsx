'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import AttachedDocumentsSection from '@/components/documents/AttachedDocumentsSection';
import SubmissionFileLink from '@/components/SubmissionFileLink';
import { ASSIGNMENTS_BUCKET, buildSubmissionPath } from '@/lib/assignments/submissionFiles';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { daysUntil } from '@/lib/forms/localDateTime';

type Assignment = {
  id: string; title: string; description: string | null; due_date: string;
  max_score: number | null; subject: { name: string } | null; term: { name: string } | null;
};
type Submission = {
  id: string; submitted_at: string; is_late: boolean;
  grade_score: number | null; grade_comment: string | null;
  file_urls: string[]; content: string | null;
};

export default function StudentAssignmentsClient({
  assignments, submissionMap: initialMap, studentId,
}: {
  assignments: Assignment[];
  submissionMap: Record<string, Submission>;
  studentId: string;
  schoolId: string;
}) {
  const supabase = createClient();
  const [subMap, setSubMap] = useState(initialMap);
  const [open, setOpen] = useState<string | null>(null);
  const [viewOpen, setViewOpen] = useState<string | null>(null);
  const [docsOpen, setDocsOpen] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [err, setErr] = useState('');
  const confirm = useConfirm();
  const toast = useToast();

  // Due dates are calendar days. `new Date('2026-12-01')` is 03:00 that day
  // in Nairobi, so students were locked out ("Deadline passed") from 03:00
  // on the day work was due. Now the whole due date counts.
  function dueStatus(due: string) {
    const days = daysUntil(due);
    if (days < 0) return { label: 'Overdue', color: 'text-rose-700 bg-rose-50' };
    if (days === 0) return { label: 'Due today', color: 'text-amber-800 bg-amber-50' };
    if (days <= 3) return { label: `Due in ${days} day${days === 1 ? '' : 's'}`, color: 'text-amber-800 bg-amber-50' };
    return { label: `Due ${new Date(`${due.slice(0, 10)}T00:00`).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}`, color: 'text-slate-600 bg-slate-100' };
  }

  function isPastDeadline(dueDate: string) {
    return daysUntil(dueDate) < 0;
  }

  async function handleSubmit(e: React.FormEvent, assignment: Assignment) {
    e.preventDefault();
    if (!studentId) return;
    if (isPastDeadline(assignment.due_date)) {
      setErr('The deadline has passed. Ask your teacher for an extension.');
      return;
    }
    if (!content.trim() && files.length === 0) {
      setErr('Type your answer or attach a file before submitting.');
      document.getElementById(`assignment-answer-${assignment.id}`)?.focus();
      return;
    }
    // Submissions can't be edited afterwards, so say so first.
    if (!(await confirm({
      title: `Submit “${assignment.title}”?`,
      body: `You can't change your answer after submitting.${files.length ? ` ${files.length} file${files.length === 1 ? '' : 's'} will be attached.` : ''}`,
      confirmLabel: 'Submit',
      cancelLabel: 'Keep working',
    }))) return;
    setSubmitting(true); setErr(''); setUploadProgress('');

    try {
      const { data: authData } = await supabase.auth.getUser();
      const { data: userRow } = await supabase.from('users').select('id, school_id').eq('auth_id', authData?.user?.id ?? '').maybeSingle();

      // Upload files to the private `assignments` bucket (SA-02). The folder
      // must be the uploader's auth uid (Storage RLS), and file_urls stores the
      // object PATH, never a public URL. Files are opened via signed URLs.
      const authUid = authData?.user?.id;
      if (files.length > 0 && !authUid) throw new Error('You must be signed in to upload files');
      const fileUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        setUploadProgress(`Uploading file ${i + 1}/${files.length}…`);
        const file = files[i]!;
        const path = buildSubmissionPath(assignment.id, authUid!, file.name);
        const { error: uploadErr } = await supabase.storage
          .from(ASSIGNMENTS_BUCKET)
          .upload(path, file, { upsert: true, contentType: file.type });
        if (uploadErr) throw new Error(`File upload failed: ${uploadErr.message}`);
        fileUrls.push(path);
      }

      setUploadProgress('');

      // Upsert submission
      const { data, error } = await supabase.from('submissions').upsert({
        school_id: userRow?.school_id,
        assignment_id: assignment.id,
        student_id: studentId,
        content: content.trim() || null,
        file_urls: fileUrls,
        submitted_at: new Date().toISOString(),
        is_late: false,
      }, { onConflict: 'assignment_id,student_id' })
        .select('id, submitted_at, is_late, grade_score, grade_comment, file_urls, content')
        .single();

      if (error) throw new Error(error.message);
      setSubMap((p) => ({ ...p, [assignment.id]: data as unknown as Submission }));
      setOpen(null); setContent(''); setFiles([]);
      toast.success(`${assignment.title} submitted`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not submit. Please try again.');
    } finally {
      setSubmitting(false); setUploadProgress('');
    }
  }

  if (assignments.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-base sm:text-sm text-slate-600">
        No assignments yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {assignments.map((a) => {
        const sub = subMap[a.id];
        const status = dueStatus(a.due_date);
        const isOpen = open === a.id;

        return (
          <div key={a.id} className={`bg-white border rounded-xl overflow-hidden ${sub ? 'border-emerald-200' : 'border-slate-200'}`}>
            <div className="px-5 py-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-800">{a.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {(a.subject as any)?.name ?? ''}
                  {(a.term as any)?.name ? ` · ${(a.term as any).name}` : ''}
                </p>
                {a.description && (
                  <p className="text-base sm:text-sm text-slate-600 mt-2 whitespace-pre-wrap">{a.description}</p>
                )}
              </div>
              <div className="shrink-0 flex flex-col items-end gap-2">
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${status.color}`}>
                  {status.label}
                </span>
                <button type="button" aria-expanded={docsOpen === a.id} onClick={() => setDocsOpen(docsOpen === a.id ? null : a.id)}
                  className="inline-flex items-center min-h-10 -my-2 px-2 -mx-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900">
                  {docsOpen === a.id ? 'Hide docs' : 'Docs'}
                </button>
                {sub ? (
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                      <Icon name="check" className="w-3.5 h-3.5" /> Submitted{sub.is_late ? ' (late)' : ''}
                      {sub.grade_score != null ? ` · ${sub.grade_score}${a.max_score ? `/${a.max_score}` : ''}` : ''}
                    </span>
                    <p className="text-xs text-slate-500">
                      Submitted on {new Date(sub.submitted_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                    <button type="button" aria-expanded={viewOpen === a.id} onClick={() => setViewOpen(viewOpen === a.id ? null : a.id)}
                      className="inline-flex items-center min-h-10 -my-2 px-2 -mx-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 underline underline-offset-2">
                      {viewOpen === a.id ? 'Hide submission' : 'View your submission'}
                    </button>
                  </div>
                ) : isPastDeadline(a.due_date) ? (
                  <span className="text-xs font-medium text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                    Deadline passed
                  </span>
                ) : (
                  <button onClick={() => { setOpen(isOpen ? null : a.id); setErr(''); setContent(''); setFiles([]); }}
                    aria-expanded={isOpen}
                    className="min-h-10 text-sm font-medium text-slate-800 border border-slate-300 px-3 rounded-lg hover:bg-slate-50">
                    {isOpen ? 'Cancel' : 'Answer'}
                  </button>
                )}
              </div>
            </div>

            {docsOpen === a.id && (
              <div className="border-t border-slate-100 px-5 py-4">
                <AttachedDocumentsSection scopeSubtype="ONLINE_ASSIGNMENT" scopeId={a.id} canManage={false} />
              </div>
            )}

            {/* Grade feedback */}
            {sub?.grade_comment && (
              <div className="mx-5 mb-4 bg-emerald-50 border border-emerald-100 rounded-lg px-4 py-2.5 text-base sm:text-sm text-emerald-800">
                <span className="font-medium">Teacher feedback:</span> {sub.grade_comment}
              </div>
            )}

            {/* Read-only view of your own submission — cannot edit/resubmit */}
            {sub && viewOpen === a.id && (
              <div className="border-t border-slate-100 px-5 py-4 bg-slate-50 space-y-3">
                {sub.content && (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1">Your answer</p>
                    <p className="text-base sm:text-sm text-slate-700 whitespace-pre-wrap">{sub.content}</p>
                  </div>
                )}
                {sub.file_urls.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1">Attached files</p>
                    <ul className="space-y-1">
                      {sub.file_urls.map((url, i) => (
                        <li key={i}>
                          <SubmissionFileLink value={url} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {!sub.content && sub.file_urls.length === 0 && (
                  <p className="text-sm text-slate-500">No content recorded for this submission.</p>
                )}
              </div>
            )}

            {/* Submission form */}
            {isOpen && !sub && (
              <form onSubmit={(e) => handleSubmit(e, a)}
                className="border-t border-slate-100 px-5 py-4 space-y-3 bg-slate-50">
                {err && <p id={`assignment-err-${a.id}`} role="alert" className="text-base sm:text-sm text-rose-700">{err}</p>}
                {uploadProgress && <p role="status" className="text-sm text-slate-600">{uploadProgress}</p>}
                <div>
                  <label htmlFor={`assignment-answer-${a.id}`} className="block text-sm font-medium text-slate-700 mb-1">Your answer (text)</label>
                  <textarea id={`assignment-answer-${a.id}`} value={content} onChange={(e) => setContent(e.target.value)} rows={4}
                    maxLength={10000} placeholder="Type your answer here…" aria-label="Your answer"
                    aria-describedby={err ? `assignment-err-${a.id}` : undefined}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm resize-y" />
                </div>
                <div>
                  <label htmlFor={`assignment-files-${a.id}`} className="block text-sm font-medium text-slate-700 mb-1">Attach files (optional)</label>
                  <input id={`assignment-files-${a.id}`} type="file" multiple accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png"
                    onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                    aria-label="Attach files"
                    className="text-base sm:text-sm text-slate-600" />
                  {files.length > 0 && (
                    <ul className="text-sm text-slate-700 mt-1 list-disc pl-5">
                      {files.map((f) => <li key={f.name}>{f.name}</li>)}
                    </ul>
                  )}
                </div>
                <div className="flex justify-end">
                  <Button type="submit" loading={submitting} loadingText="Submitting…">Submit assignment</Button>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}
