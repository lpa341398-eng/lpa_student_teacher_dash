import { supabase } from '../lib/supabase';
import { fetchAll, must, rpc } from './db';
import type { AttendanceStatus } from '../types';

export interface Mark { date: string; status: AttendanceStatus; remarks: string | null; student_id?: string; teacher_id?: string; class_id?: string; section_id?: string }
export const studentAttendance = (f: { from: string; to: string; sectionId?: string; classId?: string; studentId?: string }) => fetchAll<Mark>(() => {
  let q = supabase.from('student_attendance').select('*').gte('date', f.from).lte('date', f.to).order('date').order('id');
  if (f.sectionId) q = q.eq('section_id', f.sectionId);
  if (f.classId) q = q.eq('class_id', f.classId);
  if (f.studentId) q = q.eq('student_id', f.studentId);
  return q;
});
export const teacherAttendance = (f: { from: string; to: string; teacherId?: string }) => fetchAll<Mark>(() => {
  let q = supabase.from('teacher_attendance').select('*').gte('date', f.from).lte('date', f.to).order('date').order('id');
  if (f.teacherId) q = q.eq('teacher_id', f.teacherId);
  return q;
});
export interface RosterRow { student_id: string; roll_no: number | null; students: { full_name: string; admission_no: string } }
export const sectionRoster = (sessionId: string, sectionId: string) => must<RosterRow[]>(
  supabase.from('student_enrollments').select('student_id, roll_no, students!inner(full_name,admission_no)').eq('session_id', sessionId).eq('section_id', sectionId).eq('status', 'active').eq('is_official', true).order('roll_no'));
export const saveStudentAttendance = (section: string, date: string, entries: unknown[]) => rpc('save_student_attendance', { p_section: section, p_date: date, p_entries: entries });
export const saveTeacherAttendance = (date: string, entries: unknown[]) => rpc('save_teacher_attendance', { p_date: date, p_entries: entries });
export function summarise(marks: Mark[]) {
  const s = { present: 0, absent: 0, half_day: 0, leave: 0, total: marks.length, percent: 0 };
  marks.forEach((m) => { s[m.status]++; });
  s.percent = s.total ? Math.round(((s.present + s.half_day / 2) / s.total) * 1000) / 10 : 0;
  return s;
}
