/**
 * InvitesService unit tests: Supabase faked with a per-table result queue
 * (the established FakeQueryBuilder pattern, copied from
 * homework.service.spec.ts), extended to record insert/update payloads.
 */

import { NotFoundException } from '@nestjs/common';
import { InvitesService, hashToken, maskEmail, maskPhone } from '../invites/invites.service';
import type { SupabaseService } from '../supabase/supabase.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { AfricasTalkingClient } from '../notifications/africastalking.client';
import type { ConfigService } from '@nestjs/config';

type TableResult = { data: unknown; error: unknown };
type Write = { table: string; op: 'insert' | 'update'; payload: unknown };

class FakeQueryBuilder implements PromiseLike<TableResult> {
  constructor(private readonly result: TableResult, private readonly table: string, private readonly writes: Write[]) {}
  select() { return this; }
  update(payload: unknown) { this.writes.push({ table: this.table, op: 'update', payload }); return this; }
  insert(payload: unknown) { this.writes.push({ table: this.table, op: 'insert', payload }); return this; }
  eq() { return this; }
  is() { return this; }
  not() { return this; }
  limit() { return this; }
  maybeSingle() { return Promise.resolve(this.result); }
  single() { return Promise.resolve(this.result); }
  then<TResult1 = TableResult, TResult2 = never>(
    onfulfilled?: ((value: TableResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.result).then(onfulfilled, onrejected);
  }
}

const ok = (data: unknown): TableResult => ({ data, error: null });

function makeFakes(opts: {
  tableQueues: Record<string, TableResult[]>;
  callerRow?: Record<string, unknown> | null;
  authEmail?: string;
}) {
  const queues: Record<string, TableResult[]> = {};
  for (const [t, r] of Object.entries(opts.tableQueues)) queues[t] = [...r];
  const writes: Write[] = [];
  const updateUserById = jest.fn().mockResolvedValue({ error: null });
  const supabase = {
    admin: {
      from: (table: string) => {
        const q = queues[table];
        return new FakeQueryBuilder(q && q.length ? q.shift()! : ok(null), table, writes);
      },
      auth: {
        admin: {
          updateUserById,
          getUserById: jest.fn().mockResolvedValue({ data: { user: { email: opts.authEmail ?? null } } }),
        },
      },
    },
    currentUserRow: async () => opts.callerRow ?? null,
  } as unknown as SupabaseService;
  const sendTransactionalEmail = jest.fn().mockResolvedValue(true);
  const sendSms = jest.fn().mockResolvedValue({ success: true, providerMessageId: 'm1', cost: null });
  const svc = new InvitesService(
    supabase,
    { get: (k: string) => (k === 'NEXT_PUBLIC_APP_URL' ? 'https://app.skuli.test/' : undefined) } as unknown as ConfigService,
    { sendTransactionalEmail } as unknown as NotificationsService,
    { sendSms } as unknown as AfricasTalkingClient,
  );
  return { svc, writes, updateUserById, sendTransactionalEmail, sendSms };
}

const teacher = { id: 'u-t', auth_id: 'a-t', school_id: 's1', role: 'TEACHER', full_name: 'Jane Teacher', email: 'jane@hill.ac.ke', phone: null };
const tokenFromLink = (link: string) => new URL(link).searchParams.get('token')!;

describe('InvitesService.createAndSend', () => {
  it('emails an adult a one-time link and stores only the hash of the token', async () => {
    const { svc, writes, sendTransactionalEmail } = makeFakes({
      tableQueues: { users: [ok(teacher)], schools: [ok({ name: 'Hill School' })] },
    });
    const res = await svc.createAndSend('u-t', 'u-admin');

    expect(res).toMatchObject({ kind: 'SET_PASSWORD', delivered: true, deliveredTo: ['j***@hill.ac.ke'] });
    expect(res.link.startsWith('https://app.skuli.test/welcome?token=')).toBe(true);
    const token = tokenFromLink(res.link);
    expect(token.length).toBeGreaterThanOrEqual(40);

    // Old open invites revoked, then exactly one new row with the hash, never the raw token.
    expect(writes[0]).toMatchObject({ table: 'user_invites', op: 'update' });
    const insert = writes.find((w) => w.op === 'insert')!;
    expect(insert.payload).toMatchObject({ user_id: 'u-t', purpose: 'SELF', channel: 'EMAIL', token_hash: hashToken(token), created_by: 'u-admin' });
    expect(JSON.stringify(insert.payload)).not.toContain(token);

    expect(sendTransactionalEmail).toHaveBeenCalledWith('jane@hill.ac.ke', 'Hill School has added you to SKULI', expect.stringContaining(res.link));
  });

  it('still returns the link when the email could not be sent', async () => {
    const { svc, sendTransactionalEmail } = makeFakes({ tableQueues: { users: [ok(teacher)], schools: [ok({ name: 'Hill' })] } });
    sendTransactionalEmail.mockResolvedValue(false);
    const res = await svc.createAndSend('u-t', null);
    expect(res.delivered).toBe(false);
    expect(res.link).toContain('/welcome?token=');
  });

  it('texts a phone-only adult how to sign in with an SMS code, with no token', async () => {
    const parent = { ...teacher, role: 'PARENT', email: null, phone: '+254712345678' };
    const { svc, writes, sendSms } = makeFakes({ tableQueues: { users: [ok(parent)], schools: [ok({ name: 'Hill' })] } });
    const res = await svc.createAndSend('u-p', null);
    expect(res).toMatchObject({ kind: 'PHONE_SIGN_IN', link: 'https://app.skuli.test/login', delivered: true, deliveredTo: ['+2547*****78'] });
    expect(sendSms).toHaveBeenCalledWith('+254712345678', expect.stringContaining('with this phone number'));
    expect(writes).toHaveLength(0);
  });

  it("sends a student's set-up link to the guardians, not the student", async () => {
    const student = { ...teacher, id: 'u-s', role: 'STUDENT', full_name: 'Amani Otieno', email: null };
    const { svc, writes, sendTransactionalEmail, sendSms } = makeFakes({
      tableQueues: {
        users: [ok(student)],
        schools: [ok({ name: 'Hill' })],
        students: [ok({ id: 'stu-1' })],
        guardians: [ok([
          { guardian: { full_name: 'Mum', email: 'mum@x.test', phone: null } },
          { guardian: [{ full_name: 'Dad', email: null, phone: '0722000111' }] },
        ])],
      },
    });
    const res = await svc.createAndSend('u-s', null);
    expect(res).toMatchObject({ kind: 'SET_PASSWORD', delivered: true, deliveredTo: ['m***@x.test', '+2547*****11'] });
    expect(sendTransactionalEmail).toHaveBeenCalledWith('mum@x.test', "Set up Amani Otieno's SKULI account", expect.any(String));
    expect(sendSms).toHaveBeenCalledWith('+254722000111', expect.stringContaining(res.link));
    expect(writes.find((w) => w.op === 'insert')!.payload).toMatchObject({ purpose: 'STUDENT_VIA_GUARDIAN' });
  });

  it('marks a student with no guardian as waiting, with a link for the admin', async () => {
    const student = { ...teacher, id: 'u-s', role: 'STUDENT', email: null };
    const { svc, writes } = makeFakes({
      tableQueues: { users: [ok(student)], schools: [ok({ name: 'Hill' })], students: [ok({ id: 'stu-1' })], guardians: [ok([])] },
    });
    const res = await svc.createAndSend('u-s', null);
    expect(res).toMatchObject({ waitingForGuardian: true, delivered: false });
    expect(writes.find((w) => w.op === 'insert')!.payload).toMatchObject({ channel: 'LINK' });
  });
});

describe('InvitesService.accept', () => {
  const open = { id: 'inv-1', user_id: 'u-t', purpose: 'SELF', expires_at: '2999-01-01T00:00:00Z', accepted_at: null, revoked_at: null };

  it('sets the password and returns the login email for the account holder', async () => {
    const { svc, updateUserById } = makeFakes({
      tableQueues: { user_invites: [ok(open), ok([{ id: 'inv-1' }])], users: [ok(teacher)] },
      authEmail: 'jane@hill.ac.ke',
    });
    await expect(svc.accept('tok', 'longenough')).resolves.toEqual({ purpose: 'SELF', loginEmail: 'jane@hill.ac.ke' });
    expect(updateUserById).toHaveBeenCalledWith('a-t', { password: 'longenough' });
  });

  it('for a student invite returns the sign-in ID only (no sign-in for the guardian)', async () => {
    const { svc } = makeFakes({
      tableQueues: {
        user_invites: [ok({ ...open, purpose: 'STUDENT_VIA_GUARDIAN' }), ok([{ id: 'inv-1' }])],
        users: [ok({ ...teacher, role: 'STUDENT', full_name: 'Amani' })],
      },
      authEmail: 'adm1.hill@students.placeholder',
    });
    const res = await svc.accept('tok', 'longenough');
    expect(res).toEqual({ purpose: 'STUDENT_VIA_GUARDIAN', loginId: 'adm1.hill@students.placeholder', studentName: 'Amani' });
    expect(res).not.toHaveProperty('loginEmail');
  });

  it.each([
    ['unknown', null],
    ['expired', { ...open, expires_at: '2000-01-01T00:00:00Z' }],
    ['revoked', { ...open, revoked_at: '2026-01-01T00:00:00Z' }],
    ['already used', { ...open, accepted_at: '2026-01-01T00:00:00Z' }],
  ])('rejects an %s token without touching the password', async (_label, row) => {
    const { svc, updateUserById } = makeFakes({ tableQueues: { user_invites: [ok(row)] } });
    await expect(svc.accept('tok', 'longenough')).rejects.toBeInstanceOf(NotFoundException);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('rejects when another request claimed the link first', async () => {
    const { svc, updateUserById } = makeFakes({ tableQueues: { user_invites: [ok(open), ok([])] } });
    await expect(svc.accept('tok', 'longenough')).rejects.toBeInstanceOf(NotFoundException);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('releases the claim if the password cannot be set', async () => {
    const { svc, updateUserById, writes } = makeFakes({
      tableQueues: { user_invites: [ok(open), ok([{ id: 'inv-1' }])], users: [ok(teacher)] },
    });
    updateUserById.mockResolvedValue({ error: { message: 'weak password' } });
    await expect(svc.accept('tok', 'longenough')).rejects.toThrow('could not be saved');
    expect(writes.at(-1)).toEqual({ table: 'user_invites', op: 'update', payload: { accepted_at: null } });
  });
});

describe('InvitesService.resend', () => {
  it('404s for a user in another school', async () => {
    const { svc } = makeFakes({
      callerRow: { id: 'u-admin', school_id: 's1', role: 'ADMIN' },
      tableQueues: { users: [ok({ ...teacher, school_id: 's2' })] },
    });
    await expect(svc.resend('tok', 'u-t')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('404s for a caller who is not an admin', async () => {
    const { svc } = makeFakes({ callerRow: { id: 'u-x', school_id: 's1', role: 'TEACHER' }, tableQueues: {} });
    await expect(svc.resend('tok', 'u-t')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('masking', () => {
  it('hides most of an email or phone', () => {
    expect(maskEmail('jane@hill.ac.ke')).toBe('j***@hill.ac.ke');
    expect(maskPhone('+254712345678')).toBe('+2547*****78');
  });
});
