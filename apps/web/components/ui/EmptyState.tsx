// "Nothing here yet", with the next step. Every list page currently hand-rolls
// a grey "No … yet" line (50+ copies); this adds what to do about it.
//
//   <EmptyState title="No homework yet" body="Set the first piece for this class."
//     action={<Button href="/teacher/homework?new=1">Create homework</Button>} />

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <p className="font-medium text-slate-800">{title}</p>
      {body && <p className="mt-1 text-sm text-slate-600">{body}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
