import type { SupabaseClient } from '@supabase/supabase-js';

export type SetupStep = {
  label: string;
  description: string;
  done: boolean;
  href: string;
  action: string;
};

/**
 * The school-setup checklist, shared by /admin/setup (full list) and the
 * admin dashboard (progress + next steps). Each step is "done" once at least
 * one row of its kind exists.
 */
export async function fetchSetupSteps(supabase: SupabaseClient): Promise<SetupStep[]> {
  const [
    { count: termCount },
    { count: classCount },
    { count: subjectCount },
    { count: teacherCount },
    { count: studentCount },
    { count: timetableCount },
    { count: announcementCount },
    { count: parentCount },
  ] = await Promise.all([
    supabase.from('terms').select('*', { count: 'exact', head: true }),
    supabase.from('classes').select('*', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('subjects').select('*', { count: 'exact', head: true }),
    supabase.from('teachers').select('*', { count: 'exact', head: true }),
    supabase.from('students').select('*', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('timetable_slots').select('*', { count: 'exact', head: true }),
    supabase.from('announcements').select('*', { count: 'exact', head: true }),
    supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'PARENT').eq('is_active', true),
  ]);

  return [
    {
      label: 'Create a term',
      description: 'Set up the current academic term with start and end dates.',
      done: (termCount ?? 0) > 0,
      href: '/admin/terms',
      action: 'Add term',
    },
    {
      label: 'Create classes',
      description: 'Add the grade levels and streams (e.g. Grade 5 Blue, Form 2 North).',
      done: (classCount ?? 0) > 0,
      href: '/admin/classes',
      action: 'Add classes',
    },
    {
      label: 'Add subjects',
      description: 'Create subjects that will be taught across classes.',
      done: (subjectCount ?? 0) > 0,
      href: '/admin/subjects',
      action: 'Add subjects',
    },
    {
      label: 'Enrol teachers',
      description: 'Add teacher accounts and assign them to classes and subjects.',
      done: (teacherCount ?? 0) > 0,
      href: '/admin/teachers',
      action: 'Add teachers',
    },
    {
      label: 'Enrol students',
      description: 'Register students and assign them to their classes.',
      done: (studentCount ?? 0) > 0,
      href: '/admin/students',
      action: 'Add students',
    },
    {
      label: 'Link parents',
      description: 'Create parent accounts and link them to their children.',
      done: (parentCount ?? 0) > 0,
      href: '/admin/parents',
      action: 'Add parents',
    },
    {
      label: 'Set up timetable',
      description: 'Enter the weekly schedule — class × subject × teacher × time.',
      done: (timetableCount ?? 0) > 0,
      href: '/admin/timetable',
      action: 'Build timetable',
    },
    {
      label: 'Post first announcement',
      description: 'Send a welcome message to teachers and parents.',
      done: (announcementCount ?? 0) > 0,
      href: '/admin/announcements',
      action: 'Post announcement',
    },
  ];
}
