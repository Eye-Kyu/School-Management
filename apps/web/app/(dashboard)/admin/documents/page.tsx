'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { apiFetch, ApiError } from '@/lib/api';
import BackButton from '@/components/BackButton';
import DocumentUploadForm from '@/components/documents/DocumentUploadForm';
import DownloadButton from '@/components/documents/DownloadButton';
import RetagModal from '@/components/documents/RetagModal';
import { fileSize, scopeLabel, type DocumentRow } from '@/components/documents/documentUtils';
import { FileBadge } from '@/components/documents/FileBadge';
import { useConfirm, useToast } from '@/components/ui/Feedback';
import { TableScroll } from '@/components/ui/TableScroll';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';

type ListResponse = { rows: DocumentRow[]; total: number; page: number; pageSize: number };
type DownloadCount = { document_id: string; download_count: number; unique_user_count: number };

const SCOPE_FILTERS = ['ALL', 'SCHOOL_WIDE', 'CLASS', 'SUBJECT', 'ASSIGNMENT'] as const;

function DocumentsPageInner() {
  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [uploaders, setUploaders] = useState<{ id: string; name: string }[]>([]);
  const [downloadCounts, setDownloadCounts] = useState<Record<string, DownloadCount>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [retagging, setRetagging] = useState<DocumentRow | null>(null);

  // Filter state lives in URL query params — shareable/bookmarkable.
  const scopeFilter = (searchParams.get('scope') as (typeof SCOPE_FILTERS)[number]) ?? 'ALL';
  const uploaderFilter = searchParams.get('uploader') ?? '';
  const dateFrom = searchParams.get('from') ?? '';
  const dateTo = searchParams.get('to') ?? '';
  const q = searchParams.get('q') ?? '';

  function setParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value); else params.delete(key);
    // replace, not push: every keystroke in the search box was a Back-button step.
    router.replace(`?${params.toString()}`, { scroll: false });
  }

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const params = new URLSearchParams();
    if (scopeFilter !== 'ALL') params.set('scopeType', scopeFilter);
    if (uploaderFilter) params.set('uploaderId', uploaderFilter);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (q) params.set('q', q);
    params.set('pageSize', '100');

    try {
      const res = await apiFetch<ListResponse>(`/documents?${params.toString()}`);
      setDocs(res.rows);
      setTotal(res.total);

      if (res.rows.length > 0) {
        const ids = res.rows.map((d) => d.id).join(',');
        const counts = await apiFetch<DownloadCount[]>(`/documents/download-counts?ids=${ids}`);
        setDownloadCounts(Object.fromEntries(counts.map((c) => [c.document_id, c])));
      } else {
        setDownloadCounts({});
      }
    } catch (err) {
      // Was shown as "No documents match these filters".
      setDocs([]);
      setTotal(0);
      setLoadError(err instanceof Error ? err.message : 'unknown error');
    } finally {
      setLoading(false);
    }
  }, [scopeFilter, uploaderFilter, dateFrom, dateTo, q]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    supabase.from('classes').select('id, name').eq('is_active', true).order('name')
      .then(({ data }) => setClasses(data ?? []));
    supabase.from('subjects').select('id, name').order('name')
      .then(({ data }) => setSubjects(data ?? []));
    supabase.from('users').select('id, full_name').in('role', ['ADMIN', 'TEACHER']).order('full_name')
      .then(({ data }) => setUploaders((data ?? []).map((u) => ({ id: u.id, name: u.full_name }))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toast = useToast();
  const confirm = useConfirm();

  async function deleteDoc(doc: DocumentRow) {
    if (!(await confirm({ title: `Delete “${doc.title}”?`, body: 'Anyone it was shared with loses access.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try {
      await apiFetch(`/documents/${doc.id}`, { method: 'DELETE' });
      setDocs((p) => p.filter((d) => d.id !== doc.id));
      setTotal((t) => t - 1);
      toast.success('Document deleted');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not delete the document');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <BackButton href="/admin" />
        <div>
          <h1 className="text-2xl font-semibold">Document library</h1>
          <p className="text-sm text-slate-600 mt-0.5">Upload syllabi, past papers, school policies, and more.</p>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex gap-3 flex-wrap items-center">
          <label htmlFor="docs-q" className="sr-only">Search by title</label>
          <input
            id="docs-q"
            type="search"
            value={q}
            onChange={(e) => setParam('q', e.target.value)}
            placeholder="Search by title…"
            className="flex-1 min-w-[200px] min-h-10 rounded-lg border border-slate-300 px-3 text-base sm:text-sm"
          />
          <label htmlFor="docs-from" className="sr-only">Uploaded from</label>
          <input id="docs-from" type="date" value={dateFrom} onChange={(e) => setParam('from', e.target.value)}
            className="min-h-10 rounded-lg border border-slate-300 px-3 text-base sm:text-sm" />
          <label htmlFor="docs-to" className="sr-only">Uploaded to</label>
          <input id="docs-to" type="date" min={dateFrom || undefined} value={dateTo} onChange={(e) => setParam('to', e.target.value)}
            className="min-h-10 rounded-lg border border-slate-300 px-3 text-base sm:text-sm" />
          <label htmlFor="docs-uploader" className="sr-only">Uploaded by</label>
          <select id="docs-uploader" value={uploaderFilter} onChange={(e) => setParam('uploader', e.target.value)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-sm">
            <option value="">All uploaders</option>
            {uploaders.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <Button variant={showUpload ? 'secondary' : 'primary'} aria-expanded={showUpload} onClick={() => setShowUpload((v) => !v)}>
            {showUpload ? 'Cancel' : 'Upload document'}
          </Button>
        </div>
        <div role="group" aria-label="Show" className="flex gap-2 flex-wrap">
          {SCOPE_FILTERS.map((s) => (
            <button key={s} onClick={() => setParam('scope', s === 'ALL' ? '' : s)} aria-pressed={scopeFilter === s}
              className={`min-h-9 text-sm rounded-full px-3 font-medium transition-colors ${
                scopeFilter === s ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}>
              {s === 'ALL' ? 'All' : s === 'SCHOOL_WIDE' ? 'School-wide' : s.charAt(0) + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {!loading && docs.length > 0 && Object.values(downloadCounts).some((c) => c.download_count > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800 text-sm">Most-downloaded documents</h2>
          </div>
          <TableScroll label="Documents">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {docs
                  .map((d) => ({ doc: d, count: downloadCounts[d.id]?.download_count ?? 0 }))
                  .filter((r) => r.count > 0)
                  .sort((a, b) => b.count - a.count)
                  .slice(0, 10)
                  .map(({ doc, count }) => (
                    <tr key={doc.id}>
                      <td className="px-5 py-2 text-slate-700 truncate">{doc.title}</td>
                      <td className="px-5 py-2 text-slate-500 text-xs">{doc.uploader?.full_name ?? ''}</td>
                      <td className="px-5 py-2 text-right font-medium text-slate-800">{count}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}

      {showUpload && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <DocumentUploadForm
            classes={classes}
            subjects={subjects}
            isAdmin
            onCancel={() => setShowUpload(false)}
            onUploaded={(created) => {
              setDocs((p) => [created, ...p]);
              setTotal((t) => t + 1);
              setShowUpload(false);
              toast.success(`${created.title} uploaded`);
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
      ) : docs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          No documents match these filters.
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">{total} document{total === 1 ? '' : 's'}</p>
          {docs.map((d) => {
            const dl = downloadCounts[d.id];
            return (
              <div key={d.id} className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-2 bg-white border border-slate-200 rounded-xl px-5 py-3">
                <FileBadge mime={d.mime_type} />
                <div className="flex-1 min-w-0">
                  <DownloadButton documentId={d.id} title={d.title} className="font-medium text-slate-800 hover:underline truncate block text-left">
                    {d.title}
                  </DownloadButton>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {d.file_name}{d.file_size ? ` · ${fileSize(d.file_size)}` : ''}
                    {` · ${scopeLabel(d)}`}
                    {d.uploader ? ` · ${d.uploader.full_name}` : ''}
                    {d.tags.length > 0 ? ` · ${d.tags.join(', ')}` : ''}
                    {dl ? ` · ${dl.download_count} download${dl.download_count === 1 ? '' : 's'}` : ''}
                  </p>
                </div>
                <button onClick={() => setRetagging(d)} aria-label={`Change who can see ${d.title}`} className="min-h-9 px-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 shrink-0">
                  Change who can see it
                </button>
                <button onClick={() => deleteDoc(d)} aria-label={`Delete ${d.title}`} className="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors shrink-0"><Icon name="x" /></button>
              </div>
            );
          })}
        </div>
      )}

      {retagging && (
        <RetagModal
          doc={retagging}
          classes={classes}
          subjects={subjects}
          isAdmin
          onClose={() => setRetagging(null)}
          onSaved={(updated) => setDocs((p) => p.map((d) => (d.id === updated.id ? updated : d)))}
        />
      )}
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-600 text-center py-10">Loading…</p>}>
      <DocumentsPageInner />
    </Suspense>
  );
}
