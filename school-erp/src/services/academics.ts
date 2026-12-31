import { supabase } from '../lib/supabase';
import { must, rpc } from './db';
import type { SchoolClass, Session, Subject } from '../types';

export const listSessions = () => must<Session[]>(supabase.from('academic_sessions').select('*').order('start_date', { ascending: false }));
export async function listClasses() {
  const rows = await must<SchoolClass[]>(supabase.from('classes').select('*, sections(*)').order('sort_order').order('name'));
  rows.forEach((c) => c.sections.sort((a, b) => a.name.localeCompare(b.name)));
  return rows;
}
export const listSubjects = () => must<Subject[]>(supabase.from('subjects').select('*').order('name'));

type Table = 'academic_sessions' | 'classes' | 'sections' | 'subjects' | 'fee_structures' | 'fee_components' | 'fee_discounts' | 'payment_methods' | 'salary_structures' | 'teacher_class_assignments';
export const saveRow = (table: Table, values: Record<string, unknown>, id?: string) =>
  must(id ? supabase.from(table).update(values).eq('id', id).select().single() : supabase.from(table).insert(values).select().single());
export const deleteRow = (table: Table, id: string) => must(supabase.from(table).delete().eq('id', id).select().single());

export const setCurrentSession = (id: string) => rpc('set_current_session', { p_id: id });
export const completeClass = (classId: string, sessionId: string) => rpc<number>('complete_class', { p_class: classId, p_session: sessionId });
export const promoteStudents = (args: { from: string; students: string[]; action: string; to?: string; cls?: string; section?: string }) =>
  rpc<number>('promote_students', { p_from_session: args.from, p_students: args.students, p_action: args.action, p_to_session: args.to || null, p_to_class: args.cls || null, p_to_section: args.section || null });
