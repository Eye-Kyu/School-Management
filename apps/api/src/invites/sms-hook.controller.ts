// =============================================================================
// Supabase Auth "Send SMS" hook -> Africa's Talking
// =============================================================================
// Supabase phone sign-in (OTP) doesn't support Africa's Talking natively, so
// Supabase is configured to call this endpoint with the code instead
// (Dashboard > Authentication > Hooks > Send SMS; runbook:
// docs/runbooks/phone-sign-in.md). Requests are signed with the Standard
// Webhooks scheme; the secret Supabase shows is "v1,whsec_<base64 key>".
// =============================================================================

import { Controller, Headers, Logger, Post, Req, Res, RawBodyRequest } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiExcludeController } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Request, Response } from 'express';
import { AfricasTalkingClient, normalizePhoneNumber } from '../notifications/africastalking.client';

const TOLERANCE_SECONDS = 5 * 60;

/** Standard Webhooks signature check. Exported for tests. */
export function verifyStandardWebhook(
  secret: string,
  headers: { id?: string; timestamp?: string; signature?: string },
  rawBody: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!secret || !id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > TOLERANCE_SECONDS) return false;

  const keyB64 = secret.replace(/^v1,/, '').replace(/^whsec_/, '');
  const key = Buffer.from(keyB64, 'base64');
  if (key.length === 0) return false;
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest();

  return signature.split(' ').some((part) => {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) return false;
    const given = Buffer.from(sig, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

// Written straight to the response: the global exception filter would
// reshape an HttpException body, and Supabase reads this exact shape.
function hookError(res: Response, status: number, message: string) {
  res.status(status).json({ error: { http_code: status, message } });
}

@ApiExcludeController()
@Controller('auth/hooks')
export class SmsHookController {
  private readonly logger = new Logger(SmsHookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly sms: AfricasTalkingClient,
  ) {}

  @SkipThrottle() // Supabase is the only caller; the signature is the guard.
  @Post('send-sms')
  async sendSms(
    @Headers('webhook-id') id: string | undefined,
    @Headers('webhook-timestamp') timestamp: string | undefined,
    @Headers('webhook-signature') signature: string | undefined,
    @Req() req: RawBodyRequest<Request>,
    @Res() res: Response,
  ): Promise<void> {
    const secret = this.config.get<string>('SUPABASE_SMS_HOOK_SECRET') ?? '';
    const raw = (req.rawBody ?? Buffer.alloc(0)).toString('utf8');
    if (!verifyStandardWebhook(secret, { id, timestamp, signature }, raw)) {
      return hookError(res, 401, 'Invalid signature');
    }

    let payload: { user?: { phone?: string }; sms?: { otp?: string } };
    try {
      payload = JSON.parse(raw);
    } catch {
      return hookError(res, 400, 'Invalid JSON');
    }
    const phone = normalizePhoneNumber(payload.user?.phone ?? '');
    const otp = payload.sms?.otp;
    if (!phone || !otp) return hookError(res, 400, 'Missing phone or code');

    const result = await this.sms.sendSms(phone, `Your SKULI sign-in code is ${otp}. It expires soon; don't share it.`);
    if (!result.success) {
      this.logger.error(`OTP SMS failed: ${result.error ?? 'unknown error'}`);
      return hookError(res, 500, 'Could not send the code by SMS');
    }
    res.status(200).json({});
  }
}
