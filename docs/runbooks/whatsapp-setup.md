# WhatsApp Business (Meta Cloud API) setup

The code is in place (`apps/api/src/notifications/whatsapp.client.ts`,
`whatsapp-webhook.controller.ts`, migration `20261209000103_whatsapp_channel.sql`).
Nothing is sent until the env vars below are set on Railway. Until then the
dispatcher marks every WhatsApp row `ABANDONED` with "not configured" after 3
tries, the same way SMS behaves without Africa's Talking credentials.

## What it does

- Same notification types as SMS: `ABSENT_STUDENT` and `PAYMENT_RECEIVED`
  (`WHATSAPP_ELIGIBLE_TYPES` in `notifications.service.ts`).
- Opt-in per parent: Profile → Notification preferences → WhatsApp toggle
  (`notification_preferences.whatsapp_enabled`, default off). That toggle is
  the recipient opt-in Meta requires.
- Sent to the phone number on the user's profile (`users.phone`), normalised
  to +254… the same way SMS is.
- Independent of SMS: a parent with both toggles on gets both. There is no
  "SMS only if WhatsApp fails" fallback yet.
- Every send writes a `message_send_log` row (`channel = 'WHATSAPP'`,
  `provider = 'META_WHATSAPP'`). The status webhook then fills in
  `delivery_status` (sent / delivered / read / failed),
  `provider_conversation_id` and `pricing_category`. `cost_amount` stays
  empty: Meta's webhook gives no amount. Use Meta's billing dashboard for cost.

## 1. Owner steps in Meta (these take the longest)

1. **Meta Business portfolio**: business.facebook.com → create one for Studio
   Mizani, then **Business verification** (company documents). Allow 2–4 weeks.
2. **Meta app**: developers.facebook.com → Create app → type *Business* → add
   the **WhatsApp** product, and link it to the business portfolio.
3. **Phone number**: WhatsApp → API Setup → add a real number that is **not**
   already registered on the WhatsApp or WhatsApp Business phone apps. Set
   the display name (Meta reviews it). Copy the **Phone number ID**.
4. **Permanent token**: Business settings → System users → add an *Admin*
   system user → assign the app and the WhatsApp account → Generate token
   with `whatsapp_business_messaging` and `whatsapp_business_management`,
   expiry *Never*. (The temporary token on the API Setup page dies in 24h.)
5. **App secret**: App settings → Basic → App secret.
6. **Payment method**: WhatsApp Manager → add a card, or business-initiated
   messages are blocked.

## 2. Message template

WhatsApp Manager → Message templates → Create:

- **Category**: Utility
- **Name**: `skuli_school_update` (or set `WHATSAPP_TEMPLATE_NAME`)
- **Language**: English (`en`, or set `WHATSAPP_TEMPLATE_LANG` to match)
- **Body**:

  ```
  School update: {{1}}

  {{2}}

  Log in to the school portal for details.
  ```

- **Sample values**: `{{1}}` = `Student absence`, `{{2}}` = `Amani Wanjiru was marked absent today (Grade 6).`

Variables can't contain newlines; the client flattens them
(`toTemplateParam`). Wait for the template to show **Active** before testing.

## 3. Env vars (Railway, API service)

| Var | Value |
|---|---|
| `WHATSAPP_PHONE_NUMBER_ID` | From step 1.3 |
| `WHATSAPP_ACCESS_TOKEN` | Permanent token from step 1.4. Mark secret. |
| `WHATSAPP_APP_SECRET` | From step 1.5. Mark secret. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Any random string, e.g. `openssl rand -hex 24` |
| `WHATSAPP_TEMPLATE_NAME` | Optional, default `skuli_school_update` |
| `WHATSAPP_TEMPLATE_LANG` | Optional, default `en` |
| `WHATSAPP_GRAPH_VERSION` | Optional, default `v23.0`. Bump when Meta retires it. |

## 4. Webhook (delivery and read receipts)

Meta app → WhatsApp → Configuration → Webhook:

- **Callback URL**: `https://<railway api host>/notifications/whatsapp/webhook`
- **Verify token**: same value as `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
- Click **Verify and save**, then subscribe to the **messages** field.

POSTs without a valid `X-Hub-Signature-256` are rejected with 401.

## 5. Database

Apply `supabase/migrations/20261209000103_whatsapp_channel.sql` with the
before/after query in its header (CLAUDE.md §6). It backfills every existing
notification to `SKIPPED_PRE_WHATSAPP`, so old alerts aren't sent on deploy.

## 6. End-to-end check (don't stop at tsc)

1. As a parent with a real phone number on their profile, turn on
   *Student absence → WhatsApp* and save.
2. Mark that parent's child absent.
3. Within about a minute the dispatcher sends; the phone receives the template.
4. Check `message_send_log`: the row's `delivery_status` should go
   `sent` → `delivered` → `read` as the webhook arrives.
5. If it fails, `audit_logs` has a `notification.whatsapp_abandoned` row with
   Meta's error code. Common codes: 132001 (template name or language wrong,
   or not approved yet), 131030 (number not in the allowed list while the app
   is in development mode), 190 (expired token).
