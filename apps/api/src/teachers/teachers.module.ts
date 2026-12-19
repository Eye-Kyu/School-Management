import { Module } from '@nestjs/common';
import { InvitesModule } from '../invites/invites.module';
import { TeachersController } from './teachers.controller';
import { TeachersService } from './teachers.service';

@Module({
  imports: [InvitesModule],
  controllers: [TeachersController],
  providers: [TeachersService],
})
export class TeachersModule {}
