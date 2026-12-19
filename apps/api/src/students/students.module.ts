import { Module } from '@nestjs/common';
import { InvitesModule } from '../invites/invites.module';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';
import { Student360Service } from './student-360.service';
import { AttendanceModule } from '../attendance/attendance.module';

@Module({
  imports: [InvitesModule, AttendanceModule],
  controllers: [StudentsController],
  providers: [StudentsService, Student360Service],
})
export class StudentsModule {}
