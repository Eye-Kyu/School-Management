// =============================================================================
// InvitesService - set-up links for admin-created accounts
// =============================================================================
// Who gets what (see the migration 20261209000105 header):
//   adult with email     -> email with /welcome?token=… to choose a password
//   adult, phone only    -> SMS telling them to sign in with their number
//                           (Supabase phone OTP, codes sent via Africa's
//                           Talking by the send-sms hook); no token needed
//   student              -> set-up link to each linked guardian (email/SMS);
//                           the guardian chooses the student's password
//
// Every result carries a link the admin can copy, so onboarding still works
// when Brevo/SMS aren't configured.
//
// Service-role throughout: invites are written for another user (no user
// JWT could do that under RLS), and accept/preview are called anonymously,
// authorized by possession of the token.
// =============================================================================

import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { SupabaseService } from '../supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AfricasTalkingClient, normalizePhoneNumber } from '../notifications/africastalking.client';

export type InviteResult = {
  /** SET_PASSWORD: link to /welcome. PHONE_SIGN_IN: they sign in with an SMS code. */
  kind: 'SET_PASSWORD' | 'PHONE_SIGN_IN';
  /** For the admin to copy and pass on if delivery didn't happen. */
  link: string;
  /** Masked recipients the invite was actually delivered to. */
  deliveredTo: string[];
  delivered: boolean;
  /** Student with no guardian linked yet: the link is for the admin to hand over. */
  waitingForGuardian?: boolean;
};

type UserRow = {
  id: string;
  auth_id: string;
  school_id: string;
  role: string;
  full_name: string;
  email: string | null;
  phone: string | null;
};

const INVITE_TTL_DAYS = 7;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

export function maskPhone(raw: string): string {
  const phone = normalizePhoneNumber(raw) ?? raw;
  return phone.length <= 6 ? '***' : `${phone.slice(0, 5)}*****${phone.slice(-2)}`;
}

@Injectable()
export class InvitesService {
  private readonly logger = new Logger(InvitesService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly sms: AfricasTalkingClient,
  ) {}

  private appUrl(): string {
    return (this.config.get<string>('NEXT_PUBLIC_APP_URL') ?? 'http://localhost:3000').replace(/\/+$/, '');
  }

  private async loadUser(userId: string): Promise<UserRow | null> {
    const { data } = await this.supabase.admin
      .from('users')
      .select('id, auth_id, school_id, role, full_name, email, phone')
      .eq('id', userId)
      .is('deleted_at', null)
      .maybeSingle();
    return (data as UserRow | null) ?? null;
  }

  private async schoolName(schoolId: string): Promise<string> {
    const { data } = await this.supabase.admin.from('schools').select('name').eq('id', schoolId).maybeSingle();
    return (data?.name as string | undefined) ?? 'Your school';
  }

  /** Revoke open invites for a user, then store a new one; returns the raw token. */
  private async issueToken(
    user: UserRow,
    purpose: 'SELF' | 'STUDENT_VIA_GUARDIAN',
    channel: 'EMAIL' | 'SMS' | 'LINK',
    sentTo: string | null,
    createdBy: string | null,
  ): Promise<string> {
    const now = new Date();
    await this.supabase.admin
      .from('user_invites')
      .update({ revoked_at: now.toISOString() })
      .eq('user_id', user.id)
      .is('accepted_at', null)
      .is('revoked_at', null);

    const token = randomBytes(32).toString('base64url');
    const { error } = await this.supabase.admin.from('user_invites').insert({
      school_id: user.school_id,
      user_id: user.id,
      token_hash: hashToken(token),
      purpose,
      channel,
      sent_to: sentTo,
      expires_at: new Date(now.getTime() + INVITE_TTL_DAYS * 86_400_000).toISOString(),
      created_by: createdBy,
    });
    if (error) throw new Error(`Could not create invite: ${error.message}`);
    return token;
  }

  private async sendSms(to: string, text: string): Promise<boolean> {
    const phone = normalizePhoneNumber(to);
    if (!phone) return false;
    try {
      return (await this.sms.sendSms(phone, text)).success;
    } catch (err) {
      this.logger.warn(`Invite SMS failed: ${err instanceof Error ? err.message : err}`);
      return false;
    }
  }

  /**
   * Create (or re-create) the invite for an account and deliver it.
   * Never throws for delivery problems — the returned link is the fallback.
   */
  async createAndSend(userId: string, createdBy: string | null): Promise<InviteResult> {
    const user = await this.loadUser(userId);
    if (!user) throw new NotFoundException('User not found');
    const school = await this.schoolName(user.school_id);

    if (user.role === 'STUDENT') return this.inviteStudent(user, school, createdBy);

    if (user.email) {
      const token = await this.issueToken(user, 'SELF', 'EMAIL', maskEmail(user.email), createdBy);
      const link = `${this.appUrl()}/welcome?token=${token}`;
      const delivered = await this.notifications.sendTransactionalEmail(
        user.email,
        `${school} has added you to SKULI`,
        `Hello ${user.full_name},\n\n${school} has created a SKULI account for you.\n\n` +
          `Choose your password here (the link works for ${INVITE_TTL_DAYS} days):\n${link}\n\n` +
          `If you weren't expecting this, you can ignore this email.`,
      );
      return { kind: 'SET_PASSWORD', link, delivered, deliveredTo: delivered ? [maskEmail(user.email)] : [] };
    }

    if (user.phone) {
      // Phone-only adults sign in with an SMS code: nothing to set up.
      const link = `${this.appUrl()}/login`;
      const delivered = await this.sendSms(
        user.phone,
        `${school} added you to SKULI. Sign in at ${link} with this phone number; we'll text you a code.`,
      );
      return { kind: 'PHONE_SIGN_IN', link, delivered, deliveredTo: delivered ? [maskPhone(user.phone)] : [] };
    }

    throw new BadRequestException('This account has no email or phone number to send an invite to');
  }

  private async inviteStudent(user: UserRow, school: string, createdBy: string | null): Promise<InviteResult> {
    const { data: studentRow } = await this.supabase.admin
      .from('students').select('id').eq('user_id', user.id).maybeSingle();
    const { data: guardianRows } = studentRow
      ? await this.supabase.admin
        .from('guardians')
        .select('guardian:users!user_id(full_name, email, phone)')
        .eq('student_id', studentRow.id)
      : { data: [] };
    const guardians = (guardianRows ?? [])
      .map((g) => {
        const raw = (g as { guardian: unknown }).guardian;
        return (Array.isArray(raw) ? raw[0] : raw) as { full_name: string; email: string | null; phone: string | null } | undefined;
      })
      .filter((g): g is { full_name: string; email: string | null; phone: string | null } => !!g);

    const first = guardians[0];
    const sentToSummary = first ? (first.email ? maskEmail(first.email) : first.phone ? maskPhone(first.phone) : null) : null;
    const channel = !first ? 'LINK' : first.email ? 'EMAIL' : 'SMS';
    const token = await this.issueToken(user, 'STUDENT_VIA_GUARDIAN', channel, sentToSummary, createdBy);
    const link = `${this.appUrl()}/welcome?token=${token}`;

    if (guardians.length === 0) {
      return { kind: 'SET_PASSWORD', link, delivered: false, deliveredTo: [], waitingForGuardian: true };
    }

    const deliveredTo: string[] = [];
    for (const g of guardians) {
      if (g.email) {
        const ok = await this.notifications.sendTransactionalEmail(
          g.email,
          `Set up ${user.full_name}'s SKULI account`,
          `Hello ${g.full_name},\n\n${school} has created a SKULI account for ${user.full_name}.\n\n` +
            `Choose a password for them here (the link works for ${INVITE_TTL_DAYS} days):\n${link}\n\n` +
            `The page will show the sign-in ID they use with that password.`,
        );
        if (ok) { deliveredTo.push(maskEmail(g.email)); continue; }
      }
      if (g.phone) {
        const ok = await this.sendSms(g.phone, `${school}: set up ${user.full_name}'s SKULI login here: ${link}`);
        if (ok) deliveredTo.push(maskPhone(g.phone));
      }
    }
    return { kind: 'SET_PASSWORD', link, delivered: deliveredTo.length > 0, deliveredTo };
  }

  /**
   * After guardians are linked: send set-up links for any of these students
   * who haven't set a password through an invite yet.
   */
  async sendPendingStudentInvites(studentUserIds: string[], createdBy: string | null): Promise<void> {
    for (const userId of studentUserIds) {
      const { data: accepted } = await this.supabase.admin
        .from('user_invites').select('id').eq('user_id', userId).not('accepted_at', 'is', null).limit(1);
      if (accepted && accepted.length > 0) continue;
      try {
        await this.createAndSend(userId, createdBy);
      } catch (err) {
        this.logger.warn(`Student invite for ${userId} failed: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  /** Create + send, but never fail the caller (account creation) over it. */
  async tryCreateAndSend(userId: string, createdBy: string | null): Promise<InviteResult | null> {
    try {
      return await this.createAndSend(userId, createdBy);
    } catch (err) {
      this.logger.error(`Invite for ${userId} failed: ${err instanceof Error ? err.message : err}`);
      return null;
    }
  }

  // ── Public (token-authorized) ──────────────────────────────────────────

  private async findOpenInvite(token: string) {
    const { data } = await this.supabase.admin
      .from('user_invites')
      .select('id, user_id, purpose, expires_at, accepted_at, revoked_at')
      .eq('token_hash', hashToken(token))
      .maybeSingle();
    if (!data || data.accepted_at || data.revoked_at || new Date(data.expires_at as string) <= new Date()) {
      throw new NotFoundException('This link has expired or was already used. Ask your school to send a new one.');
    }
    return data as { id: string; user_id: string; purpose: 'SELF' | 'STUDENT_VIA_GUARDIAN' };
  }

  private async loginEmail(authId: string): Promise<string | null> {
    const { data } = await this.supabase.admin.auth.admin.getUserById(authId);
    return data?.user?.email ?? null;
  }

  async preview(token: string) {
    const invite = await this.findOpenInvite(token);
    const user = await this.loadUser(invite.user_id);
    if (!user) throw new NotFoundException('This link has expired or was already used. Ask your school to send a new one.');
    return {
      fullName: user.full_name,
      schoolName: await this.schoolName(user.school_id),
      purpose: invite.purpose,
      loginId: invite.purpose === 'STUDENT_VIA_GUARDIAN' ? await this.loginEmail(user.auth_id) : null,
    };
  }

  async accept(token: string, password: string) {
    const invite = await this.findOpenInvite(token);

    // Claim first (atomic on accepted_at IS NULL) so a link can't be used twice
    // concurrently; un-claim if the password can't be set.
    const { data: claimed } = await this.supabase.admin
      .from('user_invites')
      .update({ accepted_at: new Date().toISOString() })
      .eq('id', invite.id)
      .is('accepted_at', null)
      .is('revoked_at', null)
      .select('id');
    if (!claimed || claimed.length === 0) {
      throw new NotFoundException('This link has expired or was already used. Ask your school to send a new one.');
    }

    const user = await this.loadUser(invite.user_id);
    const { error } = user
      ? await this.supabase.admin.auth.admin.updateUserById(user.auth_id, { password })
      : { error: { message: 'User not found' } };
    if (error || !user) {
      await this.supabase.admin.from('user_invites').update({ accepted_at: null }).eq('id', invite.id);
      throw new BadRequestException('That password could not be saved. Try a longer one.');
    }

    const loginId = await this.loginEmail(user.auth_id);
    return invite.purpose === 'SELF'
      ? { purpose: invite.purpose, loginEmail: loginId }
      : { purpose: invite.purpose, loginId, studentName: user.full_name };
  }

  // ── Admin resend ───────────────────────────────────────────────────────

  async resend(accessToken: string, targetUserId: string): Promise<InviteResult> {
    const caller = await this.supabase.currentUserRow(accessToken, 'id, school_id, role');
    if (!caller || caller.role !== 'ADMIN') throw new NotFoundException('User not found');
    const target = await this.loadUser(targetUserId);
    // Cross-school: 404, not 403 (CLAUDE.md §3).
    if (!target || target.school_id !== caller.school_id) throw new NotFoundException('User not found');
    return this.createAndSend(target.id, caller.id as string);
  }
}
