import { supabase } from '../lib/supabase';
import { fetchAll, invoke, must } from './db';
import type { Profile, Teacher } from '../types';

const TEACHER = '*, profiles(*), teacher_subjects(subject_id, subjects(name))';
export const listTeachers = async () => (await must<Teacher[]>(supabase.from('teachers').select(TEACHER))).sort((a, b) => a.profiles.full_name.localeCompare(b.profiles.full_name));
export const getTeacher = (id: string) => must<Teacher>(supabase.from('teachers').select(TEACHER).eq('id', id).single());
export const createUser = (body: Record<string, unknown>) => invoke<{ id: string }>('create-user', body);
export const accountAction = (user_id: string, action: 'activate' | 'deactivate' | 'reset_password' | 'change_email', extra: Record<string, unknown> = {}) =>
  invoke('update-user-status', { user_id, action, ...extra });
export const updateProfile = (id: string, v: Partial<Profile>) => must(supabase.from('profiles').update(v).eq('id', id).select('id').single());
export const updateTeacher = (id: string, v: Record<string, unknown>) => must(supabase.from('teachers').update(v).eq('id', id).select('id').single());
export async function setTeacherSubjects(teacherId: string, ids: string[]) {
  await must(supabase.from('teacher_subjects').delete().eq('teacher_id', teacherId));
  if (ids.length) await must(supabase.from('teacher_subjects').insert(ids.map((subject_id) => ({ teacher_id: teacherId, subject_id }))));
}
export interface Assignment { id: string; teacher_id: string; session_id: string; class_id: string; section_id: string | null; is_class_teacher: boolean; classes: { name: string }; sections: { name: string } | null; subjects: { name: string } | null; academic_sessions: { name: string }; teachers: { profiles: { full_name: string } } }
export const listAssignments = (filter: { teacher_id?: string; session_id?: string }) => {
  let q = supabase.from('teacher_class_assignments').select('*, classes(name), sections(name), subjects(name), academic_sessions(name), teachers(profiles(full_name))');
  for (const [k, v] of Object.entries(filter)) if (v) q = q.eq(k, v);
  return must<Assignment[]>(q);
};
export const employmentHistory = (teacherId: string) => must<{ id: string; event: string; event_date: string; note: string | null }[]>(
  supabase.from('teacher_employment_history').select('*').eq('teacher_id', teacherId).order('created_at'));
export interface Accountant { id: string; profile_id: string; accountant_code: string; address: string | null; joining_date: string; profiles: Profile }
export const listAccountants = () => must<Accountant[]>(supabase.from('accountants').select('*, profiles(*)').order('accountant_code'));
export const updateAccountant = (id: string, v: Record<string, unknown>) => must(supabase.from('accountants').update(v).eq('id', id).select('id').single());
export const userActivity = (userId: string) => fetchAll<import('../types').AuditLog>(() => supabase.from('audit_logs').select('*').eq('user_id', userId).order('id', { ascending: false }));
