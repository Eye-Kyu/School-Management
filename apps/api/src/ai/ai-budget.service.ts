// =============================================================================
// AiBudgetService - per-school monthly AI spend ceiling
// =============================================================================
// Every Anthropic call is recorded in ai_usage_events with its token counts
// and USD cost. Before a call, assertWithinBudget() sums the school's spend
// for the current calendar month (Africa/Nairobi) and refuses once it reaches
// the school's budget: schools.ai_monthly_budget_usd if set, otherwise the
// AI_MONTHLY_BUDGET_USD env default.
//
// The check runs before the call and the cost is only known after it, so a
// burst of concurrent calls can overshoot by a few calls' worth. That is
// acceptable for a cost ceiling; the per-session rate limit (LIMITS.ai)
// bounds the burst.
//
// All reads/writes use the service-role client: ai_usage_events has no
// INSERT policy by design (no user JWT may write usage), and the budget check
// must see every row for the school, not just what the caller's role may read.
// =============================================================================

import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../supabase/supabase.service';
import { costUsd, type TokenUsage } from './pricing';

export type AiFeature =
  | 'quiz_generation'
  | 'report_comment'
  | 'tutor'
  | 'document_extraction'
  | 'plagiarism_check';

export type AiCallContext = {
  schoolId: string;
  userId: string | null;
  feature: AiFeature;
};

const DEFAULT_MONTHLY_BUDGET_USD = 20;
const NAIROBI_OFFSET_MS = 3 * 60 * 60 * 1000; // UTC+3, no DST

/** Start of the current calendar month in Africa/Nairobi, as a UTC instant. */
export function startOfNairobiMonth(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + NAIROBI_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - NAIROBI_OFFSET_MS);
}

@Injectable()
export class AiBudgetService {
  private readonly logger = new Logger(AiBudgetService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
  ) {}

  private defaultBudget(): number {
    const raw = this.config.get<string>('AI_MONTHLY_BUDGET_USD')?.trim();
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) && value >= 0 ? value : DEFAULT_MONTHLY_BUDGET_USD;
  }

  async getStatus(schoolId: string): Promise<{ spentUsd: number; budgetUsd: number; periodStart: string }> {
    const periodStart = startOfNairobiMonth().toISOString();

    const [{ data: school }, { data: rows, error }] = await Promise.all([
      this.supabase.admin.from('schools').select('ai_monthly_budget_usd').eq('id', schoolId).maybeSingle(),
      this.supabase.admin.from('ai_usage_events').select('cost_usd')
        .eq('school_id', schoolId).gte('created_at', periodStart),
    ]);
    if (error) {
      // Fail closed: if spend can't be read, don't let calls through unmetered.
      this.logger.error(`AI budget read failed for school ${schoolId}: ${error.message}`);
      throw new HttpException('AI features are temporarily unavailable. Please try again shortly.', HttpStatus.SERVICE_UNAVAILABLE);
    }

    const override = school?.ai_monthly_budget_usd;
    const budgetUsd = override === null || override === undefined ? this.defaultBudget() : Number(override);
    const spentUsd = (rows ?? []).reduce((sum, r) => sum + Number(r.cost_usd ?? 0), 0);
    return { spentUsd, budgetUsd, periodStart };
  }

  async assertWithinBudget(schoolId: string): Promise<void> {
    const { spentUsd, budgetUsd } = await this.getStatus(schoolId);
    if (spentUsd >= budgetUsd) {
      throw new HttpException(
        "Your school has used this month's AI allowance. AI features will be available again on the 1st; your school admin can contact SKULI support to raise the limit.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Best-effort: a failed write is logged, never surfaced to the user. */
  async record(ctx: AiCallContext, model: string, usage: TokenUsage | null | undefined): Promise<void> {
    if (!usage) return;
    const { error } = await this.supabase.admin.from('ai_usage_events').insert({
      school_id: ctx.schoolId,
      user_id: ctx.userId,
      feature: ctx.feature,
      model,
      input_tokens: usage.input_tokens ?? 0,
      output_tokens: usage.output_tokens ?? 0,
      cache_write_tokens: usage.cache_creation_input_tokens ?? 0,
      cache_read_tokens: usage.cache_read_input_tokens ?? 0,
      cost_usd: Number(costUsd(model, usage).toFixed(6)),
    });
    if (error) this.logger.error(`AI usage write failed (${ctx.feature}, school ${ctx.schoolId}): ${error.message}`);
  }
}
