-- ============================================================
-- User invites: set-up links for admin-created accounts
-- ============================================================
-- Until now, admin-created accounts got a Math.random() temporary password
-- shown once on screen, which the admin had to hand over by hand. Invites
-- replace that: the API emails/SMSes a one-time link to /welcome?token=...
-- where the person chooses their own password.
--
--   purpose SELF                  the account holder sets their own password
--   purpose STUDENT_VIA_GUARDIAN  a linked guardian sets the student's password
--                                 (students rarely have their own contact)
--
-- Only a sha256 of the token is stored; the raw token exists only in the
-- delivered link. Writes are service-role only (no INSERT/UPDATE/DELETE
-- policy); a school's ADMIN may read its own school's invites.
--
-- Before/after verification (CLAUDE.md §6) — run before and after applying:
--   SELECT column_name, data_type, is_nullable, column_default
--     FROM information_schema.columns
--    WHERE table_schema = 'public' AND table_name = 'user_invites'
--    ORDER BY ordinal_position;
--   SELECT policyname, cmd FROM pg_policies WHERE tablename = 'user_invites';
-- Expected diff: before = no rows; after = the columns below and exactly one
-- policy (user_invites_select, SELECT). No other table changes.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.user_invites (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id    UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  purpose      TEXT NOT NULL CHECK (purpose IN ('SELF', 'STUDENT_VIA_GUARDIAN')),
  sent_to      TEXT,
  channel      TEXT NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'LINK')),
  expires_at   TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  accepted_at  TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ,
  created_by   UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS user_invites_user_idx ON public.user_invites (user_id);

ALTER TABLE public.user_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_invites_select ON public.user_invites;
CREATE POLICY user_invites_select ON public.user_invites
  FOR SELECT
  USING (school_id = public.current_school_id() AND public.current_user_role() = 'ADMIN');
