import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsScheduler } from './notifications.scheduler';
import { NotificationsController } from './notifications.controller';
import { AfricasTalkingClient } from './africastalking.client';
import { WhatsAppClient } from './whatsapp.client';
import { WhatsAppWebhookController } from './whatsapp-webhook.controller';

@Module({
  providers: [NotificationsService, NotificationsScheduler, AfricasTalkingClient, WhatsAppClient],
  controllers: [NotificationsController, WhatsAppWebhookController],
  exports: [NotificationsService, AfricasTalkingClient],
})
export class NotificationsModule {}
