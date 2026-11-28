'use client';

import { useState } from 'react';
import { apiFetch, apiUpload, ApiError } from '@/lib/api';
import ScopePicker, { type ScopeValue } from './ScopePicker';
import { fileSize, type DocumentRow } from './documentUtils';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button } from '@/components/ui/Button';
import type { FieldErrors } from '@/lib/forms/fieldErrors';

/** Matches MAX_UPLOAD_BYTES in apps/api/src/documents/documents.controller.ts. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.jpg,.jpeg,.png';
const LABELS = { title: 'Title', scope: 'Who can see it', tags: 'Tags', file: 'File' };
const IDS = { title: 'doc-title', scope: 'doc-scope', tags: 'doc-tags', file: 'doc-file' };

/**
 * The one document upload form, shared by the documents library, the admin
 * documents page and the "Attached documents" section of homework/quizzes.
 * Before, three hand-rolled copies did nothing at all when the title or file
 * was missing, and a file over the server's 25 MB limit uploaded in full
 * before failing.
 */
export default function DocumentUploadForm({
  fixedScope,
  classes = [],
  subjects = [],
  isAdmin = false,
  showTags = true,
  submitLabel = 'Upload',
  onUploaded,
  onCancel,
}: {
  /** Upload straight into this scope (e.g. one homework) with no picker. */
  fixedScope?: ScopeValue;
  classes?: { id: string; name: string }[];
  subjects?: { id: string; name: string }[];
  isAdmin?: boolean;
  showTags?: boolean;
  submitLabel?: string;
  onUploaded: (doc: DocumentRow) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [scope, setScope] = useState<ScopeValue>(fixedScope ?? { scopeType: 'SCHOOL_WIDE' });
  const [tags, setTags] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  function pickFile(f: File | null) {
    setFile(f);
    // A sensible default title from the file name, editable.
    if (f && !title.trim()) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
    setErrors(({ file: _, ...rest }) => rest);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs: FieldErrors = {};
    if (!file) errs.file = 'Choose the file to upload';
    else if (file.size > MAX_UPLOAD_BYTES) errs.file = `That file is ${fileSize(file.size)}. The limit is 25 MB.`;
    if (!title.trim()) errs.title = 'Give the document a title';
    if (!fixedScope && scope.scopeType !== 'SCHOOL_WIDE' && !scope.scopeId) errs.scope = 'Choose which one';
    setErrors(errs);
    if (Object.keys(errs).length || !file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title.trim());
      if (showTags) formData.append('tags', tags);
      formData.append('scopeType', scope.scopeType);
      if (scope.scopeSubtype) formData.append('scopeSubtype', scope.scopeSubtype);
      if (scope.scopeId) formData.append('scopeId', scope.scopeId);

      const created = await apiUpload<DocumentRow>('/documents', formData);
      onUploaded(created);
      // Extract + chunk the text in the background so the AI tutor can use
      // the content, not just the title. Failure here doesn't affect the upload.
      apiFetch('/ai/process-document', { method: 'POST', body: JSON.stringify({ documentId: created.id }) }).catch(() => {});
    } catch (err) {
      setServerError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not upload. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <ErrorSummary errors={errors} labels={LABELS} ids={IDS} message={serverError} />
      <Field id={IDS.file} label={LABELS.file} hint="PDF, Word, Excel, PowerPoint, text or an image, up to 25 MB." error={errors.file} required>
        {(p) => (
          <input
            {...p}
            type="file"
            accept={ACCEPT}
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            className="block w-full text-base sm:text-sm text-slate-700 file:mr-3 file:min-h-10 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-4 file:text-sm file:font-medium file:text-slate-800 hover:file:bg-slate-50"
          />
        )}
      </Field>
      <Field id={IDS.title} label={LABELS.title} error={errors.title} required>
        {(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={inputClass} />}
      </Field>

      {!fixedScope && (
        <div id={IDS.scope} tabIndex={-1} className="space-y-1">
          <ScopePicker value={scope} onChange={(v) => { setScope(v); setErrors(({ scope: _, ...rest }) => rest); }} classes={classes} subjects={subjects} isAdmin={isAdmin} />
          {errors.scope && <p className="text-sm text-rose-700">{errors.scope}</p>}
        </div>
      )}

      {showTags && (
        <Field id={IDS.tags} label={`${LABELS.tags} (optional)`} hint="Separate with commas, e.g. syllabus, maths, term 1" error={errors.tags}>
          {(p) => <input {...p} value={tags} onChange={(e) => setTags(e.target.value)} className={inputClass} />}
        </Field>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={uploading}>Cancel</Button>
        <Button type="submit" loading={uploading} loadingText="Uploading…">{submitLabel}</Button>
      </div>
    </form>
  );
}
