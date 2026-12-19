import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';
import { SmsHookController } from './sms-hook.controller';

@Module({
  imports: [NotificationsModule],
  controllers: [InvitesController, SmsHookController],
  providers: [InvitesService],
  exports: [InvitesService],
})
export class InvitesModule {}
