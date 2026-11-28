import { Icon } from '@/components/ui/Icon';
import { fileKind } from './documentUtils';

/** File-type marker for document lists (was an emoji per type). */
export function FileBadge({ mime }: { mime: string | null }) {
  const kind = fileKind(mime);
  return (
    <span className="shrink-0 inline-flex flex-col items-center justify-center w-11 h-11 rounded-lg bg-slate-100 text-slate-600">
      <Icon name="file" className="w-4 h-4" />
      <span className="text-[10px] font-semibold leading-none mt-0.5">{kind}</span>
    </span>
  );
}
