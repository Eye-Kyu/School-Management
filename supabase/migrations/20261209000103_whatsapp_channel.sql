-- ============================================================
-- WhatsApp Business (Meta Cloud API) as a notification channel
-- ============================================================
-- Phase 1 backlog item 1 (docs/phase-1/00-backlog.md). WhatsApp gets its own
-- lifecycle on notifications, independent of SMS and email, with the same
-- shape as sms_status (20260726000067 + 20260728000075):
--   PENDING -> SENDING (atomic claim, BUG-4) -> SENT | ABANDONED
--
-- Existing rows are backfilled to SKIPPED_PRE_WHATSAPP so the dispatcher
-- never sends WhatsApp for notifications created before this channel
-- existed (the dispatcher looks back 48 hours, so a plain PENDING default
-- would otherwise send a burst of old alerts on deploy).
--
-- whatsapp_enabled is opt-in (DEFAULT false): Meta requires a recipient to
-- have opted in before a business sends them WhatsApp messages, and the
-- profile toggle is that opt-in.
--
-- message_send_log gains delivery tracking, written by the Meta status
-- webhook (sent / delivered / read / failed). Meta bills per conversation,
-- not per message, so the webhook also records the conversation id and its
-- pricing category; cost_amount stays NULL for WhatsApp rows (Meta's
-- webhook reports no amount).
--
-- Column allowlist (SA-27, 20261112000098): notifications_update_allowlist
-- only lets end users change is_read/acknowledged_at, so the new columns
-- are automatically protected from user-JWT writes. All writes here come
-- from the service-role dispatcher / webhook.
--
-- Before/after verification (CLAUDE.md §6) — run before and after applying:
--   SELECT column_name, data_type, is_nullable, column_default
--     FROM information_schema.columns
--    WHERE table_schema = 'public'
--      AND table_name IN ('notifications','notification_preferences','message_send_log')
--    ORDER BY table_name, ordinal_position;
--   SELECT whatsapp_status, count(*) FROM public.notifications GROUP BY 1;  -- after only
-- Expected diff: only the columns below added; every pre-existing row reads
-- SKIPPED_PRE_WHATSAPP.
-- ============================================================

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS whatsapp_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS whatsapp_send_attempts INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS whatsapp_sent_at TIMESTAMPTZ;

UPDATE public.notifications SET whatsapp_status = 'SKIPPED_PRE_WHATSAPP';

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_whatsapp_status_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_whatsapp_status_check
  CHECK (whatsapp_status IN ('PENDING', 'SENDING', 'SENT', 'ABANDONED', 'SKIPPED_PRE_WHATSAPP'));

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS whatsapp_enabled BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.message_send_log
  ADD COLUMN IF NOT EXISTS delivery_status TEXT,
  ADD COLUMN IF NOT EXISTS delivery_status_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivery_error TEXT,
  ADD COLUMN IF NOT EXISTS provider_conversation_id TEXT,
  ADD COLUMN IF NOT EXISTS pricing_category TEXT;

-- Status webhooks look rows up by the provider's message id.
CREATE INDEX IF NOT EXISTS message_send_log_provider_message_idx
  ON public.message_send_log (provider, provider_message_id);

INSERT INTO public._migration_log (filename) VALUES ('20261209000103_whatsapp_channel.sql') ON CONFLICT (filename) DO NOTHING;
