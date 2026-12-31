// Dashboards, settings, audit trail and the teacher portal
import { supabase } from '../lib/supabase';
import { fetchAll, must, rpc } from './db';
import type { AuditLog, Settings, TeacherClass, TeacherStudent } from '../types';

export const schoolInfo = () => rpc<Settings>('school_info');
export const getSettings = () => must<Settings>(supabase.from('school_settings').select('*').eq('id', 1).single());
export const saveSettings = (v: Partial<Settings>) => must(supabase.from('school_settings').update(v).eq('id', 1).select('id').single());
export const financeSummary = () => rpc<any>('finance_summary');
export const adminDashboard = () => rpc<any>('admin_dashboard');
export const auditLogs = (from: string, to: string) => fetchAll<AuditLog>(() => supabase.from('audit_logs').select('*').gte('created_at', `${from}T00:00:00+05:30`).lte('created_at', `${to}T23:59:59+05:30`).order('id', { ascending: false }));
export const myActivity = (userId: string) => must<AuditLog[]>(supabase.from('audit_logs').select('*').eq('user_id', userId).order('id', { ascending: false }).limit(500));
export const myClasses = () => rpc<TeacherClass[]>('teacher_my_classes');
export const myStudents = () => fetchAll<TeacherStudent>(() => supabase.rpc('teacher_students'));
export const teacherAddStudent = (p: Record<string, unknown>) => rpc('teacher_add_student', { p });
export const teacherUpdateStudent = (id: string, p: Record<string, unknown>) => rpc('teacher_update_student', { p_student: id, p });
export const teacherSetRemoved = (id: string, removed: boolean, reason?: string) => rpc('teacher_set_removed', { p_student: id, p_removed: removed, p_reason: reason ?? null });
