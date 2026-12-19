import {
  Controller, Get, Post, Query, Headers, Req, Res, HttpCode, ForbiddenException, UnauthorizedException,
  type RawBodyRequest,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiExcludeEndpoint } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { NotificationsService } from './notifications.service';
import { WhatsAppClient } from './whatsapp.client';

/**
 * Meta WhatsApp Cloud API webhook. Public (no AuthGuard): Meta can't send a
 * Supabase JWT. GET is the one-time subscription handshake, checked against
 * WHATSAPP_WEBHOOK_VERIFY_TOKEN; POST carries delivery statuses, checked
 * against X-Hub-Signature-256 (HMAC of the raw body with WHATSAPP_APP_SECRET).
 *
 * Callback URL to register in the Meta app dashboard:
 *   https://<api host>/notifications/whatsapp/webhook
 */
@ApiTags('notifications')
@SkipThrottle() // Meta retries on 429; the signature check is the guard
@Controller('notifications/whatsapp/webhook')
export class WhatsAppWebhookController {
  constructor(
    private readonly svc: NotificationsService,
    private readonly whatsApp: WhatsAppClient,
  ) {}

  @ApiExcludeEndpoint()
  @Get()
  verify(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') token: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
    @Res() res: Response,
  ) {
    if (!this.whatsApp.verifySubscription(mode, token) || !challenge) {
      throw new ForbiddenException('Webhook verification failed');
    }
    // Meta expects the bare challenge echoed back as text, not JSON.
    res.status(200).type('text/plain').send(challenge);
  }

  @ApiOperation({ summary: 'Meta WhatsApp status webhook (no auth — signature verified)' })
  @HttpCode(200)
  @Post()
  async receive(
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Req() req: RawBodyRequest<Request>,
  ) {
    const raw = req.rawBody ?? Buffer.alloc(0);
    if (!this.whatsApp.verifySignature(raw, signature)) {
      throw new UnauthorizedException('Invalid signature');
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      return { received: true }; // signed but unparseable — nothing to do, and a non-200 only makes Meta retry
    }
    await this.svc.handleWhatsAppWebhook(payload as Parameters<NotificationsService['handleWhatsAppWebhook']>[0]);
    return { received: true };
  }
}
