import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { normalizePhoneNumber } from './africastalking.client';

export type SendWhatsAppResult = {
  success: boolean;
  providerMessageId: string | null;
  error?: string;
};

type GraphSendResponse = {
  messages?: { id: string }[];
  error?: { message?: string; code?: number; error_data?: { details?: string } };
};

const GRAPH_BASE = 'https://graph.facebook.com';
const DEFAULT_GRAPH_VERSION = 'v23.0';
const DEFAULT_TEMPLATE_NAME = 'skuli_school_update';
const DEFAULT_TEMPLATE_LANG = 'en';
// Meta caps a body-parameter value at 1024 chars; leave room for the
// template's fixed text.
const MAX_PARAM_LENGTH = 900;

/**
 * Meta rejects template parameters that contain newlines, tabs or more than
 * four consecutive spaces (error 132018). Notification bodies are free text,
 * so flatten them instead of letting the send fail.
 */
export function toTemplateParam(text: string): string {
  const flat = text.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  if (flat.length <= MAX_PARAM_LENGTH) return flat || '-';
  return `${flat.slice(0, MAX_PARAM_LENGTH - 1).trimEnd()}…`;
}

/**
 * Thin wrapper around the WhatsApp Business Cloud API (Meta Graph API). Hand-
 * rolled fetch, no SDK, the same way AfricasTalkingClient is — and, like it, a
 * real NestJS provider so e2e tests can overrideProvider() it with a mock.
 *
 * Every message is a pre-approved *template* message: Meta only allows free-
 * form text inside a 24-hour window opened by the parent messaging first, and
 * every notification here is business-initiated. One generic UTILITY template
 * carries all eligible notification types, with two body parameters:
 * {{1}} = notification title, {{2}} = notification body. The exact template
 * text to submit for approval is in docs/runbooks/whatsapp-setup.md.
 */
@Injectable()
export class WhatsAppClient {
  private readonly phoneNumberId: string | null;
  private readonly accessToken: string | null;
  private readonly appSecret: string | null;
  private readonly verifyToken: string | null;
  private readonly graphVersion: string;
  readonly templateName: string;
  readonly templateLang: string;

  constructor(config: ConfigService) {
    this.phoneNumberId = config.get<string>('WHATSAPP_PHONE_NUMBER_ID') || null;
    this.accessToken = config.get<string>('WHATSAPP_ACCESS_TOKEN') || null;
    this.appSecret = config.get<string>('WHATSAPP_APP_SECRET') || null;
    this.verifyToken = config.get<string>('WHATSAPP_WEBHOOK_VERIFY_TOKEN') || null;
    this.graphVersion = config.get<string>('WHATSAPP_GRAPH_VERSION') || DEFAULT_GRAPH_VERSION;
    this.templateName = config.get<string>('WHATSAPP_TEMPLATE_NAME') || DEFAULT_TEMPLATE_NAME;
    this.templateLang = config.get<string>('WHATSAPP_TEMPLATE_LANG') || DEFAULT_TEMPLATE_LANG;
  }

  async sendTemplate(recipient: string, title: string, body: string): Promise<SendWhatsAppResult> {
    if (!this.phoneNumberId || !this.accessToken) {
      return { success: false, providerMessageId: null, error: 'WhatsApp credentials not configured' };
    }

    const e164 = normalizePhoneNumber(recipient);
    if (!e164) {
      return { success: false, providerMessageId: null, error: `Could not normalize phone number: ${recipient}` };
    }

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: e164.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: this.templateName,
        language: { code: this.templateLang },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: toTemplateParam(title) },
              { type: 'text', text: toTemplateParam(body) },
            ],
          },
        ],
      },
    };

    let res: Response;
    try {
      res = await fetch(`${GRAPH_BASE}/${this.graphVersion}/${encodeURIComponent(this.phoneNumberId)}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      return { success: false, providerMessageId: null, error: err instanceof Error ? err.message : 'Network error' };
    }

    let data: GraphSendResponse;
    try {
      data = (await res.json()) as GraphSendResponse;
    } catch {
      return { success: false, providerMessageId: null, error: `Non-JSON response (HTTP ${res.status})` };
    }

    const messageId = data.messages?.[0]?.id ?? null;
    if (!res.ok || !messageId) {
      const e = data.error;
      const detail = e?.error_data?.details ? ` (${e.error_data.details})` : '';
      return {
        success: false,
        providerMessageId: messageId,
        error: e?.message ? `${e.code ?? res.status}: ${e.message}${detail}` : `Unexpected response (HTTP ${res.status})`,
      };
    }
    return { success: true, providerMessageId: messageId };
  }

  /** Meta's webhook subscription handshake (GET with hub.* query params). */
  verifySubscription(mode: string | undefined, token: string | undefined): boolean {
    if (!this.verifyToken || mode !== 'subscribe' || !token) return false;
    const a = Buffer.from(token);
    const b = Buffer.from(this.verifyToken);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /**
   * Checks X-Hub-Signature-256 ("sha256=<hex HMAC of the raw body, keyed by
   * the app secret>"). No app secret configured means nothing can be trusted.
   */
  verifySignature(rawBody: Buffer, header: string | undefined): boolean {
    if (!this.appSecret || !header?.startsWith('sha256=')) return false;
    const expected = createHmac('sha256', this.appSecret).update(rawBody).digest('hex');
    const given = header.slice('sha256='.length);
    if (given.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(given, 'utf8'), Buffer.from(expected, 'utf8'));
  }
}
