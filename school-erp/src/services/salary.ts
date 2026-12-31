import { supabase } from '../lib/supabase';
import { fetchAll, invoke, must, rpc } from './db';
import type { SalaryPayment, SalaryRecord } from '../types';

export const listRecords = (f: { month?: string; teacherId?: string } = {}) => fetchAll<SalaryRecord>(() => {
  let q = supabase.from('salary_records').select('*').order('salary_month', { ascending: false }).order('teacher_name').order('id');
  if (f.month) q = q.eq('salary_month', `${f.month}-01`);
  if (f.teacherId) q = q.eq('teacher_id', f.teacherId);
  return q;
});
export const listPayments = (f: { from?: string; to?: string; teacherId?: string } = {}) => fetchAll<SalaryPayment>(() => {
  let q = supabase.from('salary_payments').select('*, salary_records(salary_month,teacher_name,teacher_code)').order('payment_date', { ascending: false }).order('id');
  if (f.from) q = q.gte('payment_date', f.from);
  if (f.to) q = q.lte('payment_date', f.to);
  if (f.teacherId) q = q.eq('teacher_id', f.teacherId);
  return q;
});
export const structureHistory = (teacherId: string) => must<{ id: string; monthly_salary: number; effective_from: string; note: string | null }[]>(
  supabase.from('salary_structures').select('*').eq('teacher_id', teacherId).order('effective_from', { ascending: false }));
export const adjustments = (recordId: string) => must<{ id: string; kind: string; amount: number; reason: string; created_at: string }[]>(
  supabase.from('salary_adjustments').select('*').eq('record_id', recordId).order('created_at'));
export const generateSalaries = (month: string) => rpc<number>('generate_salary_records', { p_month: `${month}-01` });
export const addAdjustment = (record: string, kind: string, amount: number, reason: string) => rpc('add_salary_adjustment', { p_record: record, p_kind: kind, p_amount: amount, p_reason: reason });
export const paySalary = (p: Record<string, unknown>) => invoke('process-salary-payment', p);
