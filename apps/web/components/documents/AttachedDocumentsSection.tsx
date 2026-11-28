'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/api';
import DownloadButton from './DownloadButton';
import DocumentUploadForm from './DocumentUploadForm';
import { fileSize, type DocumentRow } from './documentUtils';
import { FileBadge } from './FileBadge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';

type ListResponse = { rows: DocumentRow[]; total: number };
type Subtype = 'HOMEWORK' | 'QUIZ' | 'ONLINE_ASSIGNMENT';

// Shared "Attached documents" section for homework/quiz/assignment detail
// pages (Task 7) — teachers who created the assignment get an "Attach
// document" upload form defaulted to this exact assignment; everyone else
// gets a read-only list with download buttons.
export default function AttachedDocumentsSection({
  scopeSubtype, scopeId, canManage,
}: {
  scopeSubtype: Subtype;
  scopeId: string;
  canManage: boolean;
}) {
  const toast = useToast();
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<ListResponse>(
        `/documents?scopeType=ASSIGNMENT&scopeSubtype=${scopeSubtype}&scopeId=${scopeId}&pageSize=50`,
      );
      setDocs(res.rows);
    } catch (err) {
      // Was shown as "No attached documents".
      setDocs([]);
      setLoadError(err instanceof Error ? err.message : 'unknown error');
    } finally {
      setLoading(false);
    }
  }, [scopeSubtype, scopeId]);

  useEffect(() => { load(); }, [load]);

  return (
    <section aria-labelledby={`attached-${scopeId}`} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
        <h2 id={`attached-${scopeId}`} className="font-semibold text-slate-800 text-sm">Attached documents</h2>
        {canManage && (
          <Button variant="ghost" size="sm" aria-expanded={showUpload} onClick={() => setShowUpload((v) => !v)}>
            {showUpload ? 'Cancel' : 'Attach a document'}
          </Button>
        )}
      </div>

      {showUpload && canManage && (
        <div className="px-5 py-4 border-b border-slate-100">
          <DocumentUploadForm
            fixedScope={{ scopeType: 'ASSIGNMENT', scopeSubtype, scopeId }}
            showTags={false}
            submitLabel="Attach"
            onCancel={() => setShowUpload(false)}
            onUploaded={(created) => {
              setDocs((p) => [created, ...p]);
              setShowUpload(false);
              toast.success(`${created.title} attached`);
            }}
          />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-600 text-center py-6">Loading…</p>
      ) : loadError ? (
        <div role="alert" className="px-5 py-4 text-sm text-rose-800 flex flex-wrap items-center justify-between gap-2">
          <span>Could not load the attached documents ({loadError}).</span>
          <Button variant="secondary" size="sm" onClick={load}>Try again</Button>
        </div>
      ) : docs.length === 0 ? (
        <p className="text-sm text-slate-600 text-center py-6">No attached documents.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-5 py-2.5">
              <FileBadge mime={d.mime_type} />
              <div className="flex-1 min-w-0">
                <DownloadButton documentId={d.id} title={d.title} className="text-sm font-medium text-slate-800 hover:underline truncate block text-left">
                  {d.title}
                </DownloadButton>
                <p className="text-xs text-slate-500">{d.file_name}{d.file_size ? ` · ${fileSize(d.file_size)}` : ''}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
