// AI spend metering: pricing math, the Nairobi month boundary, and the
// budget gate (override vs env default, fail-closed on read errors).

import { HttpException, HttpStatus } from '@nestjs/common';
import { AiBudgetService, startOfNairobiMonth } from '../ai/ai-budget.service';
import { costUsd } from '../ai/pricing';
import type { SupabaseService } from '../supabase/supabase.service';
import type { ConfigService } from '@nestjs/config';

type Result = { data: unknown; error: unknown };

// Minimal chainable stand-in: every filter returns itself, awaiting resolves
// to the table's canned result, and inserts are captured.
function fakeSupabase(tables: Record<string, Result>, inserts: { table: string; row: unknown }[] = []) {
  const from = (table: string) => {
    const result = tables[table] ?? { data: null, error: null };
    const qb: Record<string, unknown> = {
      select: () => qb,
      eq: () => qb,
      gte: () => qb,
      maybeSingle: () => Promise.resolve(result),
      insert: (row: unknown) => {
        inserts.push({ table, row });
        return Promise.resolve({ error: null });
      },
      then: (resolve: (r: Result) => unknown) => Promise.resolve(result).then(resolve),
    };
    return qb;
  };
  return { admin: { from } } as unknown as SupabaseService;
}

const config = (env: Record<string, string | undefined>) =>
  ({ get: (k: string) => env[k] }) as unknown as ConfigService;

describe('costUsd', () => {
  it('prices input, output, cache writes (1.25x) and cache reads (0.1x)', () => {
    // Opus 4.8: $5 in / $25 out per MTok
    const usd = costUsd('claude-opus-4-8', {
      input_tokens: 1_000_000,
      output_tokens: 1_000_000,
      cache_creation_input_tokens: 1_000_000,
      cache_read_input_tokens: 1_000_000,
    });
    expect(usd).toBeCloseTo(5 + 25 + 6.25 + 0.5, 6);
  });

  it('meters an unknown model at the most expensive known rate, never zero', () => {
    expect(costUsd('claude-something-new', { output_tokens: 1_000_000 })).toBeCloseTo(25, 6);
  });
});

describe('startOfNairobiMonth', () => {
  it('is 21:00 UTC on the last day of the previous month', () => {
    expect(startOfNairobiMonth(new Date('2026-12-09T10:00:00Z')).toISOString()).toBe('2026-11-30T21:00:00.000Z');
  });

  it('rolls over at Nairobi midnight, not UTC midnight', () => {
    // 22:00 UTC on Nov 30 is already 01:00 on Dec 1 in Nairobi.
    expect(startOfNairobiMonth(new Date('2026-11-30T22:00:00Z')).toISOString()).toBe('2026-11-30T21:00:00.000Z');
    expect(startOfNairobiMonth(new Date('2026-11-30T20:00:00Z')).toISOString()).toBe('2026-10-31T21:00:00.000Z');
  });
});

describe('AiBudgetService', () => {
  const usage = (cost: number[]) => ({ data: cost.map((c) => ({ cost_usd: c })), error: null });

  it('allows calls under the env default when the school has no override', async () => {
    const svc = new AiBudgetService(
      fakeSupabase({ schools: { data: { ai_monthly_budget_usd: null }, error: null }, ai_usage_events: usage([3, 4]) }),
      config({ AI_MONTHLY_BUDGET_USD: '10' }),
    );
    await expect(svc.assertWithinBudget('s1')).resolves.toBeUndefined();
    await expect(svc.getStatus('s1')).resolves.toMatchObject({ spentUsd: 7, budgetUsd: 10 });
  });

  it('refuses with 429 once spend reaches the budget', async () => {
    const svc = new AiBudgetService(
      fakeSupabase({ schools: { data: { ai_monthly_budget_usd: null }, error: null }, ai_usage_events: usage([6, 4]) }),
      config({ AI_MONTHLY_BUDGET_USD: '10' }),
    );
    const err = await svc.assertWithinBudget('s1').catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
  });

  it("uses the school's own budget over the env default, and 0 blocks AI", async () => {
    const svc = new AiBudgetService(
      fakeSupabase({ schools: { data: { ai_monthly_budget_usd: '0' }, error: null }, ai_usage_events: usage([]) }),
      config({ AI_MONTHLY_BUDGET_USD: '100' }),
    );
    await expect(svc.assertWithinBudget('s1')).rejects.toBeInstanceOf(HttpException);
  });

  it('falls back to $20 when the env value is missing or invalid', async () => {
    for (const env of [undefined, '', 'abc', '-5']) {
      const svc = new AiBudgetService(
        fakeSupabase({ schools: { data: null, error: null }, ai_usage_events: usage([]) }),
        config({ AI_MONTHLY_BUDGET_USD: env }),
      );
      await expect(svc.getStatus('s1')).resolves.toMatchObject({ budgetUsd: 20 });
    }
  });

  it('fails closed when usage cannot be read', async () => {
    const svc = new AiBudgetService(
      fakeSupabase({ schools: { data: null, error: null }, ai_usage_events: { data: null, error: { message: 'boom' } } }),
      config({}),
    );
    const err = await svc.assertWithinBudget('s1').catch((e) => e);
    expect((err as HttpException).getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
  });

  it('records tokens and computed cost', async () => {
    const inserts: { table: string; row: unknown }[] = [];
    const svc = new AiBudgetService(fakeSupabase({}, inserts), config({}));
    await svc.record(
      { schoolId: 's1', userId: 'u1', feature: 'tutor' },
      'claude-haiku-4-5',
      { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 500 },
    );
    expect(inserts).toEqual([{
      table: 'ai_usage_events',
      row: expect.objectContaining({
        school_id: 's1', user_id: 'u1', feature: 'tutor', model: 'claude-haiku-4-5',
        input_tokens: 1000, output_tokens: 200, cache_read_tokens: 500,
        cost_usd: 0.00205, // 1000*$1 + 200*$5 + 500*$0.1, per MTok
      }),
    }]);
  });
});
