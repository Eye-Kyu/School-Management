# Phone sign-in (SMS codes via Africa's Talking)

Parents and teachers who have only a phone number sign in with their number
and a 6-digit code sent by SMS. Supabase Auth generates and checks the code,
and calls the SKULI API to deliver it through Africa's Talking: Supabase has
no built-in Africa's Talking provider.

```
login page --signInWithOtp--> Supabase Auth --Send SMS hook--> POST /auth/hooks/send-sms --> Africa's Talking
```

Do this **after** the API is deployed at a public HTTPS address: Supabase must
be able to reach the hook.

## Prerequisites

- API deployed, e.g. `https://api.skuli.app`.
- Africa's Talking live: `AFRICASTALKING_USERNAME`, `AFRICASTALKING_API_KEY`,
  `AFRICASTALKING_MODE=production` set on the API. In sandbox mode, messages
  only reach the Africa's Talking simulator, not real phones.

## Steps (Supabase dashboard)

1. **Authentication > Hooks > Send SMS hook**: add a hook.
   - Type: **HTTPS**
   - URL: `https://<api-host>/auth/hooks/send-sms`
   - Generate a secret and copy it (it looks like `v1,whsec_...`).
2. On the API host, set `SUPABASE_SMS_HOOK_SECRET` to that secret and redeploy.
3. **Authentication > Sign In / Providers > Phone**: enable it. The SMS
   provider fields can stay empty; the hook replaces the provider.
4. **Authentication > Sign In / Providers**: under User Signups, turn
   **Allow new users to sign up** off. Accounts are created by schools; the
   login page also asks Supabase not to create users on unknown numbers.
5. Optional: **Authentication > Rate Limits**: check the SMS limit per hour
   fits a busy morning (each sign-in sends one SMS, roughly KES 1).

## Check it works

1. Pick a test parent account that has a phone number you can receive on.
2. On `/login`, choose the phone tab, enter the number, request a code.
3. The SMS arrives from Africa's Talking; enter the code; you land on the
   parent dashboard.

If no SMS arrives:
- API logs show `OTP SMS failed: …`: an Africa's Talking problem (credit, mode,
  number format).
- API logs show nothing: Supabase isn't reaching the hook. Check the URL and
  that the API is up (`/health/live`).
- The login page shows "There's no account for that": the number isn't on any
  SKULI account (as expected for unknown numbers).
- 401 in the API logs: `SUPABASE_SMS_HOOK_SECRET` doesn't match the hook's
  secret in Supabase.
