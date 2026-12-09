-- ============================================================
-- AI usage metering + per-school monthly budget
-- ============================================================
-- Launch-readiness finding: AI routes had no spend ceiling. One school (or
-- one student hammering the tutor) could run up an unbounded Anthropic bill
-- that the platform pays.
--
-- ai_usage_events: one row per Anthropic call, written by the API with the
-- service-role client after the call returns (token counts from the
-- response's `usage`, cost computed in apps/api/src/ai/pricing.ts). No
-- INSERT/UPDATE/DELETE policy exists, so no user JWT can write or alter
-- usage; school ADMINs can read their own school's rows.
--
-- schools.ai_monthly_budget_usd: per-school override. NULL means "use the
-- platform default" (API env AI_MONTHLY_BUDGET_USD). 0 blocks AI entirely
-- without touching module toggles. The month is the calendar month in
-- Africa/Nairobi.
--
-- Before/after verification (CLAUDE.md §6) — run before and after applying:
--   SELECT column_name, data_type, is_nullable, column_default
--     FROM information_schema.columns
--    WHERE table_schema = 'public'
--      AND table_name IN ('schools', 'ai_usage_events')
--    ORDER BY table_name, ordinal_position;
--   SELECT policyname, cmd FROM pg_policies WHERE tablename = 'ai_usage_events';
-- Expected diff: schools gains ai_monthly_budget_usd (numeric, nullable, no
-- default); ai_usage_events appears with the columns below and exactly one
-- policy (ai_usage_events_select, SELECT). No existing row changes.
-- ============================================================

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS ai_monthly_budget_usd NUMERIC(10, 2)
    CHECK (ai_monthly_budget_usd IS NULL OR ai_monthly_budget_usd >= 0);

CREATE TABLE IF NOT EXISTS public.ai_usage_events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id          UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  user_id            UUID REFERENCES public.users(id) ON DELETE SET NULL,
  feature            TEXT NOT NULL,
  model              TEXT NOT NULL,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
  cost_usd           NUMERIC(12, 6) NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The budget check sums one school's rows for the current month.
CREATE INDEX IF NOT EXISTS ai_usage_events_school_created_idx
  ON public.ai_usage_events (school_id, created_at);

ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_usage_events_select ON public.ai_usage_events;
CREATE POLICY ai_usage_events_select ON public.ai_usage_events
  FOR SELECT
  USING (school_id = public.current_school_id() AND public.current_user_role() = 'ADMIN');
