import { createClient } from '@/lib/supabase/server';
import BackButton from '@/components/BackButton';
import Link from 'next/link';
import { fetchSetupSteps } from '@/lib/setup/fetchSetupSteps';
import { Icon } from '@/components/ui/Icon';

function Check({ done }: { done: boolean }) {
  return done
    ? <span className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0"><Icon name="check" label="Done" className="w-4 h-4" /></span>
    : <span className="w-6 h-6 rounded-full border-2 border-slate-300 flex items-center justify-center shrink-0" />;
}

export default async function SetupChecklistPage() {
  const supabase = createClient();

  const steps = await fetchSetupSteps(supabase);

  const completed = steps.filter((s) => s.done).length;
  const pct = Math.round((completed / steps.length) * 100);

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-4">
        <BackButton href="/admin" />
        <div>
          <h1 className="text-2xl font-semibold">School setup</h1>
          <p className="text-sm text-slate-500 mt-0.5">Complete these steps to get your school running.</p>
        </div>
      </div>

      {/* Progress */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-slate-700">{completed} of {steps.length} steps complete</p>
          <span className={`text-sm font-bold ${pct === 100 ? 'text-emerald-600' : 'text-slate-600'}`}>{pct}%</span>
        </div>
        <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-emerald-500' : 'bg-slate-800'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        {pct === 100 && (
          <p className="text-sm text-emerald-600 font-medium">Setup complete! Your school is ready to use.</p>
        )}
      </div>

      {/* Steps */}
      <div className="space-y-2">
        {steps.map((step, i) => (
          <div
            key={i}
            className={`bg-white border rounded-xl px-5 py-4 flex items-center gap-4 ${
              step.done ? 'border-emerald-100' : 'border-slate-200'
            }`}
          >
            <Check done={step.done} />
            <div className="flex-1 min-w-0">
              <p className={`font-medium ${step.done ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                {step.label}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">{step.description}</p>
            </div>
            {!step.done && (
              <Link
                href={step.href}
                className="shrink-0 text-xs bg-slate-900 text-white px-3 py-1.5 rounded-lg hover:bg-slate-700 font-medium"
              >
                {step.action}
              </Link>
            )}
          </div>
        ))}
      </div>

      {/* Next steps after full setup */}
      {pct === 100 && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-2">
          <h2 className="font-semibold text-slate-800">What to do next</h2>
          <ul className="text-sm text-slate-600 space-y-1 list-disc list-inside">
            <li>Ask teachers to start marking daily attendance</li>
            <li>Share the parent login URL so parents can track their children</li>
            <li>Create the term's assessment schedule in the gradebook</li>
            <li>Set up fee balances via CSV import</li>
          </ul>
        </div>
      )}
    </div>
  );
}
