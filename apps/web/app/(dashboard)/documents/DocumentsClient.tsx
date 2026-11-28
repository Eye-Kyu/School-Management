'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/api';
import DownloadButton from '@/components/documents/DownloadButton';
import DocumentUploadForm from '@/components/documents/DocumentUploadForm';
import { fileSize, type DocumentRow } from '@/components/documents/documentUtils';
import { FileBadge } from '@/components/documents/FileBadge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';
import { inputClass } from '@/components/ui/Field';

type ListResponse = { rows: DocumentRow[]; total: number; page: number; pageSize: number };

// Teacher/student/parent's "school-wide documents" view — Task 6. Shows
// only SCHOOL_WIDE documents; CLASS/SUBJECT scope surfaces are deferred to
// the follow-up PR that ships alongside role-facing subject/class detail
// pages (schema + RLS already support them, per the Phase 2 plan — only
// this view's own filtering doesn't surface them yet).
export default function DocumentsClient({
  role, classes, subjects,
}: {
  role: string;
  classes: { id: string; name: string }[];
  subjects: { id: string; name: string }[];
}) {
  const canUpload = role === 'TEACHER' || role === 'ADMIN';
  const toast = useToast();

  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<ListResponse>('/documents?scopeType=SCHOOL_WIDE&pageSize=100');
      setDocs(res.rows);
    } catch (err) {
      // Was shown as "No school-wide documents yet".
      setDocs([]);
      setLoadError(err instanceof Error ? err.message : 'unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const q = search.trim().toLowerCase();
  const filtered = docs.filter((d) => !q || d.title.toLowerCase().includes(q) || d.tags.some((t) => t.toLowerCase().includes(q)));

  return (
    <div className="space-y-4">
      <div className="flex gap-3 flex-wrap">
        <label htmlFor="doc-search" className="sr-only">Search documents</label>
        <input id="doc-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by title or tag…"
          className={`${inputClass} flex-1 min-w-[200px] !w-auto`} />
        {canUpload && (
          <Button variant={showUpload ? 'secondary' : 'primary'} aria-expanded={showUpload} onClick={() => setShowUpload((v) => !v)}>
            {showUpload ? 'Cancel' : 'Upload document'}
          </Button>
        )}
      </div>

      {showUpload && canUpload && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <DocumentUploadForm
            classes={classes}
            subjects={subjects}
            isAdmin={role === 'ADMIN'}
            onCancel={() => setShowUpload(false)}
            onUploaded={(created) => {
              if (created.scope_type === 'SCHOOL_WIDE') setDocs((p) => [created, ...p]);
              setShowUpload(false);
              toast.success(created.scope_type === 'SCHOOL_WIDE'
                ? `${created.title} uploaded`
                : `${created.title} uploaded. It isn't listed here because it is only for one class, subject or assignment.`);
            }}
          />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-600 text-center py-10">Loading…</p>
      ) : loadError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800 space-y-2">
          <p>Could not load documents ({loadError}).</p>
          <Button variant="secondary" size="sm" onClick={load}>Try again</Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          {q ? 'No documents match your search.' : 'No school-wide documents yet.'}
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map((d) => (
            <li key={d.id} className="flex items-center gap-4 bg-white border border-slate-200 rounded-xl px-5 py-3">
              <FileBadge mime={d.mime_type} />
              <div className="flex-1 min-w-0">
                <DownloadButton documentId={d.id} title={d.title} className="font-medium text-slate-800 hover:underline truncate block text-left">
                  {d.title}
                </DownloadButton>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {d.file_name}{d.file_size ? ` · ${fileSize(d.file_size)}` : ''}
                  {d.uploader ? ` · ${d.uploader.full_name}` : ''}
                  {d.tags.length > 0 ? ` · ${d.tags.join(', ')}` : ''}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
