import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import { WhatsAppClient, toTemplateParam } from '../notifications/whatsapp.client';

function configWith(values: Record<string, string>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

const CREDS = { WHATSAPP_PHONE_NUMBER_ID: '1234567890', WHATSAPP_ACCESS_TOKEN: 'tok' };

describe('toTemplateParam', () => {
  it('flattens newlines, tabs and runs of spaces (Meta error 132018)', () => {
    expect(toTemplateParam('Line one\n\nLine\ttwo     end')).toBe('Line one Line two end');
  });

  it('never sends an empty parameter', () => {
    expect(toTemplateParam('   ')).toBe('-');
  });

  it('truncates very long text under Meta\'s 1024-char cap', () => {
    const out = toTemplateParam('x'.repeat(5000));
    expect(out.length).toBeLessThanOrEqual(900);
    expect(out.endsWith('…')).toBe(true);
  });
});

describe('WhatsAppClient.sendTemplate', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    jest.restoreAllMocks();
  });

  it('returns an error and never calls fetch when credentials are missing', async () => {
    const client = new WhatsAppClient(configWith({}));
    const fetchSpy = jest.spyOn(global, 'fetch');
    const result = await client.sendTemplate('+254712345678', 't', 'b');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not configured/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects an unnormalizable phone number without calling fetch', async () => {
    const client = new WhatsAppClient(configWith(CREDS));
    const fetchSpy = jest.spyOn(global, 'fetch');
    const result = await client.sendTemplate('not-a-phone', 't', 'b');
    expect(result.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sends the configured template to a digits-only number and returns the wamid', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.ABC' }] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const client = new WhatsAppClient(configWith({ ...CREDS, WHATSAPP_TEMPLATE_NAME: 'my_tpl' }));

    const result = await client.sendTemplate('0712 345 678', 'Absent today', 'Amani was\nmarked absent');

    expect(result).toEqual({ success: true, providerMessageId: 'wamid.ABC' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://graph.facebook.com/v23.0/1234567890/messages');
    expect(init.headers.Authorization).toBe('Bearer tok');
    const body = JSON.parse(init.body);
    expect(body.to).toBe('254712345678');
    expect(body.template.name).toBe('my_tpl');
    expect(body.template.language.code).toBe('en');
    expect(body.template.components[0].parameters).toEqual([
      { type: 'text', text: 'Absent today' },
      { type: 'text', text: 'Amani was marked absent' },
    ]);
  });

  it('surfaces Meta\'s error code and message on failure', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { code: 132001, message: 'Template name does not exist in the translation' } }),
    }) as unknown as typeof fetch;
    const client = new WhatsAppClient(configWith(CREDS));
    const result = await client.sendTemplate('+254712345678', 't', 'b');
    expect(result.success).toBe(false);
    expect(result.error).toContain('132001');
  });

  it('treats a network error as a retryable failure', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNRESET')) as unknown as typeof fetch;
    const client = new WhatsAppClient(configWith(CREDS));
    const result = await client.sendTemplate('+254712345678', 't', 'b');
    expect(result).toEqual({ success: false, providerMessageId: null, error: 'ECONNRESET' });
  });
});

describe('WhatsAppClient webhook checks', () => {
  const client = new WhatsAppClient(configWith({ WHATSAPP_APP_SECRET: 'shh', WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'verify-me' }));
  const body = Buffer.from('{"object":"whatsapp_business_account"}');
  const goodSig = `sha256=${createHmac('sha256', 'shh').update(body).digest('hex')}`;

  it('accepts the subscription handshake only with the right token', () => {
    expect(client.verifySubscription('subscribe', 'verify-me')).toBe(true);
    expect(client.verifySubscription('subscribe', 'wrong')).toBe(false);
    expect(client.verifySubscription('unsubscribe', 'verify-me')).toBe(false);
    expect(client.verifySubscription('subscribe', undefined)).toBe(false);
  });

  it('accepts a correct X-Hub-Signature-256 and rejects anything else', () => {
    expect(client.verifySignature(body, goodSig)).toBe(true);
    expect(client.verifySignature(Buffer.from('{"tampered":1}'), goodSig)).toBe(false);
    expect(client.verifySignature(body, 'sha256=deadbeef')).toBe(false);
    expect(client.verifySignature(body, undefined)).toBe(false);
  });

  it('trusts nothing when no secrets are configured', () => {
    const bare = new WhatsAppClient(configWith({}));
    expect(bare.verifySignature(body, goodSig)).toBe(false);
    expect(bare.verifySubscription('subscribe', '')).toBe(false);
  });
});
