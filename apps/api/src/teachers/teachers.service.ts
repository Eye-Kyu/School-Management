import { Injectable, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../supabase/supabase.service';
import { InvitesService } from '../invites/invites.service';
import { strongRandomPassword } from '../common/random-password';
import type { CreateTeacherInput, UpdateTeacherInput } from '@school-manager/types';

@Injectable()
export class TeachersService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly invites: InvitesService,
  ) {}

  async list(accessToken: string) {
    const client = this.supabase.forUser(accessToken);
    const { data, error } = await client
      .from('teachers')
      .select(`
        id, staff_no, department, department_id, created_at,
        department_row:departments(id, name),
        user:users!inner(id, full_name, email, phone, is_active)
      `)
      .order('created_at');
    if (error) throw new Error(error.message);
    return data ?? [];
  }

  async create(accessToken: string, input: CreateTeacherInput) {
    const client = this.supabase.forUser(accessToken);
    await this.requireAdmin(accessToken);

    const { data: school } = await client.from('schools').select('id').single();
    if (!school) throw new ForbiddenException('No school found');

    if (!input.email && !input.phone) {
      throw new BadRequestException('Teacher must have either an email or phone number');
    }

    // 1. Create the Supabase auth user (admin client bypasses RLS)
    // Never shown to anyone: the teacher sets their own via the invite link.
    const password = strongRandomPassword();
    const { data: authData, error: authError } = await this.supabase.admin.auth.admin.createUser({
      email: input.email,
      phone: input.phone,
      password,
      email_confirm: true,
      phone_confirm: !!input.phone,
      user_metadata: {
        school_id: school.id,
        role: 'TEACHER',
        full_name: input.fullName,
      },
      // SA-10: the signup trigger reads role/school_id from app_metadata (service-role-only).
      app_metadata: { school_id: school.id, role: 'TEACHER' },
    });
    if (authError) throw new BadRequestException(authError.message);

    const authUserId = authData.user.id;

    // 2. Upsert the public.users row (trigger may have already created it)
    const userId = randomUUID();
    const { error: userError } = await this.supabase.admin
      .from('users')
      .upsert({
        id: userId,
        school_id: school.id,
        auth_id: authUserId,
        email: input.email ?? null,
        phone: input.phone ?? null,
        full_name: input.fullName,
        role: 'TEACHER',
        updated_at: new Date().toISOString(),
      }, { onConflict: 'auth_id' });
    if (userError) throw new Error(userError.message);

    // Get the actual user id (may differ if trigger created it first)
    const { data: userRow } = await this.supabase.admin
      .from('users')
      .select('id')
      .eq('auth_id', authUserId)
      .single();

    const actualUserId = userRow?.id ?? userId;

    // 3. Create the teachers profile row
    const teacherId = randomUUID();
    const { data: teacher, error: teacherError } = await this.supabase.admin
      .from('teachers')
      .insert({
        id: teacherId,
        school_id: school.id,
        user_id: actualUserId,
        staff_no: input.staffNo,
        department: input.department ?? null,
        department_id: input.departmentId ?? null,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (teacherError) throw new Error(teacherError.message);

    await this.audit(client, accessToken, school.id, 'teacher.create', 'teacher', teacherId, {
      fullName: input.fullName,
      staffNo: input.staffNo,
    });

    const caller = await this.supabase.currentUserRow(accessToken, 'id');
    const invite = await this.invites.tryCreateAndSend(actualUserId, (caller?.id as string | undefined) ?? null);
    return { ...teacher, userId: actualUserId, invite };
  }

  async update(accessToken: string, teacherId: string, input: UpdateTeacherInput) {
    const client = this.supabase.forUser(accessToken);
    await this.requireAdmin(accessToken);

    const { data: teacher } = await client
      .from('teachers')
      .select('user_id, school_id')
      .eq('id', teacherId)
      .maybeSingle();
    if (!teacher) throw new NotFoundException('Teacher not found');

    const now = new Date().toISOString();
    const userPatch: Record<string, unknown> = { updated_at: now };
    if (input.fullName !== undefined) userPatch.full_name = input.fullName;
    if (input.email !== undefined) userPatch.email = input.email;
    if (input.phone !== undefined) userPatch.phone = input.phone;
    if (input.isActive !== undefined) userPatch.is_active = input.isActive;

    const { error } = await client.from('users').update(userPatch).eq('id', teacher.user_id);
    if (error) throw new Error(error.message);

    if (input.department !== undefined || input.departmentId !== undefined) {
      const teacherPatch: Record<string, unknown> = { updated_at: now };
      if (input.department !== undefined) teacherPatch.department = input.department;
      if (input.departmentId !== undefined) teacherPatch.department_id = input.departmentId;
      const { error: teacherErr } = await client
        .from('teachers')
        .update(teacherPatch)
        .eq('id', teacherId);
      if (teacherErr) throw new Error(teacherErr.message);
    }

    await this.audit(client, accessToken, teacher.school_id, 'teacher.update', 'teacher', teacherId, { ...userPatch, department: input.department, departmentId: input.departmentId });
    return { updated: true };
  }

  async softDelete(accessToken: string, teacherId: string) {
    const client = this.supabase.forUser(accessToken);
    await this.requireAdmin(accessToken);

    const { data: teacher } = await client
      .from('teachers')
      .select('user_id, school_id')
      .eq('id', teacherId)
      .maybeSingle();
    if (!teacher) throw new NotFoundException('Teacher not found');

    await client.from('users').update({
      deleted_at: new Date().toISOString(),
      is_active: false,
      updated_at: new Date().toISOString(),
    }).eq('id', teacher.user_id);

    await this.audit(client, accessToken, teacher.school_id, 'teacher.delete', 'teacher', teacherId, {});
    return { deleted: true };
  }

  private async requireAdmin(accessToken: string) {
    const role = await this.supabase.getUserRole(accessToken);
    if (role !== 'ADMIN') throw new ForbiddenException('Admin role required');
  }

  private async audit(client: ReturnType<SupabaseService['forUser']>, accessToken: string, schoolId: string, action: string, entityType: string, entityId: string, metadata: unknown) {
    const me = await this.supabase.currentUserRow(accessToken, 'id') as { id: string } | null;
    await client.from('audit_logs').insert({ id: randomUUID(), school_id: schoolId, user_id: me?.id ?? null, action, entity_type: entityType, entity_id: entityId, metadata });
  }
}
