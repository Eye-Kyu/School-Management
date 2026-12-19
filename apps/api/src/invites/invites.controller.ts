import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InviteAcceptInput, InvitePreviewInput } from '@school-manager/types';
import { AuthGuard } from '../auth/auth.guard';
import { AccessToken } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { LIMITS } from '../common/throttle/limits';
import { InvitesService } from './invites.service';

@ApiTags('invites')
@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @ApiOperation({ summary: 'Who an invite link is for (public; the token is the credential)' })
  @Throttle(LIMITS.publicLow)
  @HttpCode(200)
  @Post('preview')
  preview(@Body(new ZodValidationPipe(InvitePreviewInput)) body: InvitePreviewInput) {
    return this.invites.preview(body.token);
  }

  @ApiOperation({ summary: 'Set the password through an invite link (public; the token is the credential)' })
  @Throttle(LIMITS.publicLow)
  @HttpCode(200)
  @Post('accept')
  accept(@Body(new ZodValidationPipe(InviteAcceptInput)) body: InviteAcceptInput) {
    return this.invites.accept(body.token, body.password);
  }

  @ApiOperation({ summary: 'Re-send an account invite (school ADMIN, same school)' })
  @UseGuards(AuthGuard)
  @Post('users/:userId')
  resend(@AccessToken() token: string, @Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.invites.resend(token, userId);
  }
}
