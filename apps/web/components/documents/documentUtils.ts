export function fileSize(bytes: number | null) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Short file-type label for FileBadge (emoji icons were replaced; CLAUDE.md §9). */
export function fileKind(mime: string | null): string {
  if (!mime) return 'FILE';
  if (mime.includes('pdf')) return 'PDF';
  if (mime.includes('presentation') || mime.includes('powerpoint')) return 'PPT';
  if (mime.includes('sheet') || mime.includes('excel')) return 'XLS';
  if (mime.includes('word') || mime.includes('document')) return 'DOC';
  if (mime.startsWith('image')) return 'IMG';
  if (mime.startsWith('text')) return 'TXT';
  return 'FILE';
}

export type DocumentRow = {
  id: string;
  title: string;
  file_name: string;
  file_size: number | null;
  mime_type: string | null;
  tags: string[];
  scope_type: 'SCHOOL_WIDE' | 'CLASS' | 'SUBJECT' | 'ASSIGNMENT';
  scope_subtype: 'HOMEWORK' | 'QUIZ' | 'ONLINE_ASSIGNMENT' | null;
  scope_id: string | null;
  uploaded_by_id: string;
  created_at: string;
  updated_at: string;
  uploader: { full_name: string } | null;
};

export function scopeLabel(row: Pick<DocumentRow, 'scope_type' | 'scope_subtype'>) {
  if (row.scope_type === 'SCHOOL_WIDE') return 'School-wide';
  if (row.scope_type === 'CLASS') return 'Class';
  if (row.scope_type === 'SUBJECT') return 'Subject';
  if (row.scope_subtype === 'HOMEWORK') return 'Homework';
  if (row.scope_subtype === 'QUIZ') return 'Quiz';
  return 'Assignment';
}
