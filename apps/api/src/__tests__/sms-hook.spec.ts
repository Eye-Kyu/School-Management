// Supabase "Send SMS" hook: Standard Webhooks signature check, and the
// controller's responses (Supabase reads the error shape).

import { createHmac } from 'crypto';
import { SmsHookController, verifyStandardWebhook } from '../invites/sms-hook.controller';
import type { AfricasTalkingClient } from '../notifications/africastalking.client';
import type { ConfigService } from '@nestjs/config';

const KEY = Buffer.from('test-signing-key-32-bytes-long!!');
const SECRET = `v1,whsec_${KEY.toString('base64')}`;
const NOW = 1_800_000_000;

function sign(id: string, ts: number, body: string, key = KEY) {
  return `v1,${createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64')}`;
}

describe('verifyStandardWebhook', () => {
  const body = JSON.stringify({ user: { phone: '254712345678' }, sms: { otp: '123456' } });

  it('accepts a correctly signed request', () => {
    expect(verifyStandardWebhook(SECRET, { id: 'msg_1', timestamp: String(NOW), signature: sign('msg_1', NOW, body) }, body, NOW)).toBe(true);
  });

  it('accepts when any of several space-separated signatures matches (key rotation)', () => {
    const sig = `v1,AAAA ${sign('msg_1', NOW, body)}`;
    expect(verifyStandardWebhook(SECRET, { id: 'msg_1', timestamp: String(NOW), signature: sig }, body, NOW)).toBe(true);
  });

  it('rejects a tampered body', () => {
    const sig = sign('msg_1', NOW, body);
    expect(verifyStandardWebhook(SECRET, { id: 'msg_1', timestamp: String(NOW), signature: sig }, body.replace('123456', '000000'), NOW)).toBe(false);
  });

  it('rejects a timestamp outside the 5-minute window (replay)', () => {
    const old = NOW - 6 * 60;
    expect(verifyStandardWebhook(SECRET, { id: 'msg_1', timestamp: String(old), signature: sign('msg_1', old, body) }, body, NOW)).toBe(false);
  });

  it('rejects a signature made with another key, and a missing secret', () => {
    const other = sign('msg_1', NOW, body, Buffer.from('another-key-entirely-different!!'));
    expect(verifyStandardWebhook(SECRET, { id: 'msg_1', timestamp: String(NOW), signature: other }, body, NOW)).toBe(false);
    expect(verifyStandardWebhook('', { id: 'msg_1', timestamp: String(NOW), signature: sign('msg_1', NOW, body) }, body, NOW)).toBe(false);
  });
});

describe('SmsHookController', () => {
  function call(opts: { secret?: string; body: string; sign?: boolean; smsOk?: boolean }) {
    const sendSms = jest.fn().mockResolvedValue({ success: opts.smsOk ?? true, providerMessageId: null, cost: null, error: 'down' });
    const ctrl = new SmsHookController(
      { get: () => opts.secret ?? SECRET } as unknown as ConfigService,
      { sendSms } as unknown as AfricasTalkingClient,
    );
    const now = Math.floor(Date.now() / 1000);
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const promise = ctrl.sendSms(
      'msg_1', String(now), opts.sign === false ? 'v1,bad' : sign('msg_1', now, opts.body),
      { rawBody: Buffer.from(opts.body) } as never,
      res as never,
    );
    return { promise, res, sendSms };
  }

  it('sends the code by SMS to the normalised number and returns {}', async () => {
    const { promise, res, sendSms } = call({ body: JSON.stringify({ user: { phone: '254712345678' }, sms: { otp: '123456' } }) });
    await promise;
    expect(sendSms).toHaveBeenCalledWith('+254712345678', expect.stringContaining('123456'));
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({});
  });

  it('401s in the shape Supabase reads when the signature is wrong, and sends nothing', async () => {
    const { promise, res, sendSms } = call({ body: '{}', sign: false });
    await promise;
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: { http_code: 401, message: 'Invalid signature' } });
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('500s when the SMS provider fails, so Supabase reports the failure', async () => {
    const { promise, res } = call({ body: JSON.stringify({ user: { phone: '+254712345678' }, sms: { otp: '1' } }), smsOk: false });
    await promise;
    expect(res.status).toHaveBeenCalledWith(500);
  });
});
