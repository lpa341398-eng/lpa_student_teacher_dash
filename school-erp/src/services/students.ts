import { supabase } from '../lib/supabase';
import { fetchAll, must, rpc } from './db';
import type { Enrollment, Student } from '../types';

const SELECT = '*, student_enrollments(*, classes(name), sections(name), academic_sessions(name,is_current))';
export const listStudents = () => fetchAll<Student>(() => supabase.from('students').select(SELECT).order('full_name').order('id'));
export const getStudent = (id: string) => must<Student>(supabase.from('students').select(SELECT).eq('id', id).single());
export const admitStudent = (p: Record<string, unknown>) => rpc<string>('admit_student', { p });
export const updateStudent = (id: string, v: Record<string, unknown>) => must(supabase.from('students').update(v).eq('id', id).select('id').single());
export const removeStudent = (id: string) => rpc<'archived' | 'deleted'>('remove_student', { p_student: id });
export const setEnrollment = (e: { student: string; session: string; cls: string; section: string; roll: number | null; transport: boolean; discount: string | null }) =>
  rpc('set_enrollment', { p_student: e.student, p_session: e.session, p_class: e.cls, p_section: e.section, p_roll: e.roll, p_transport: e.transport, p_discount: e.discount });
export const classRequests = () => must<(Enrollment & { students: { full_name: string; admission_no: string } })[]>(
  supabase.from('student_enrollments').select('*, students(full_name,admission_no), classes(name), sections(name)').eq('status', 'active').or('is_official.eq.false,removed_at.not.is.null'));
export const reviewRequest = (id: string, approve: boolean) => rpc('review_class_request', { p_enrollment: id, p_approve: approve });
/** The enrollment to show for a student: current session first, then the newest. */
export const currentEnrollment = (s: Student, sessionId?: string) =>
  [...(s.student_enrollments ?? [])].filter((e) => !sessionId || e.session_id === sessionId)
    .sort((a, b) => Number(!!b.academic_sessions?.is_current) - Number(!!a.academic_sessions?.is_current) || Number(b.status === 'active') - Number(a.status === 'active') || b.enrolled_on.localeCompare(a.enrolled_on))[0];
