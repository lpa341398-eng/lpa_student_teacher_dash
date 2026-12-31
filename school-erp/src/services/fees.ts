import { supabase } from '../lib/supabase';
import { fetchAll, invoke, must, rpc } from './db';
import type { Defaulter, Discount, FeeStudent, FeeTxn, LedgerRow, PaymentMethod } from '../types';

export const listMethods = () => must<PaymentMethod[]>(supabase.from('payment_methods').select('*').order('name'));
export const listDiscounts = () => must<Discount[]>(supabase.from('fee_discounts').select('*').order('name'));
export const searchStudents = (q: string, classId?: string) => rpc<FeeStudent[]>('search_fee_students', { p_query: q, p_class: classId || null });
export const ledger = async (studentId: string) => fetchAll<LedgerRow>(() => supabase.rpc('fee_ledger', { p_student: studentId }));
export const collectFee = (payment: Record<string, unknown>) => invoke<{ transaction_id: string }>('process-fee-payment', payment);
export interface TxnFilter { from?: string; to?: string; classId?: string; sessionId?: string; studentId?: string }
export function listTransactions(f: TxnFilter = {}) {
  return fetchAll<FeeTxn>(() => {
    let q = supabase.from('fee_transactions').select('*, fee_payment_allocations(*)').order('paid_at', { ascending: false }).order('id');
    if (f.from) q = q.gte('paid_on', f.from);
    if (f.to) q = q.lte('paid_on', f.to);
    if (f.classId) q = q.eq('class_id', f.classId);
    if (f.sessionId) q = q.eq('session_id', f.sessionId);
    if (f.studentId) q = q.eq('student_id', f.studentId);
    return q;
  });
}
export const getTransaction = (id: string) => must<FeeTxn>(supabase.from('fee_transactions').select('*, fee_payment_allocations(*)').eq('id', id).single());
export const refundFee = (txn: string, items: { allocation_id: string; amount: number }[], reason: string) => rpc('refund_fee', { p_txn: txn, p_items: items, p_reason: reason });
export const voidFee = (txn: string, reason: string) => rpc('void_fee', { p_txn: txn, p_reason: reason });
export const correctFee = (txn: string, method: string, reference: string, reason: string) => rpc('correct_fee_details', { p_txn: txn, p_method: method, p_reference: reference, p_reason: reason });
export const logReceipt = (txn: string, event: 'generate' | 'download' | 'print') => rpc('log_receipt_event', { p_txn: txn, p_event: event });
export const defaulters = (f: { session?: string; cls?: string; section?: string; month?: string; status?: string }) =>
  fetchAll<Defaulter>(() => supabase.rpc('fee_defaulters', { p_session: f.session || null, p_class: f.cls || null, p_section: f.section || null, p_month: f.month ? `${f.month}-01` : null, p_status: f.status || null }));
export interface Component { id: string; structure_id: string; name: string; component_type: string; frequency: string; due_month: number | null; amount: number; charge_key: string }
export interface Structure { id: string; session_id: string; class_id: string; due_day: number; late_fee: number; fee_components: Component[] }
export const listStructures = (sessionId: string) => must<Structure[]>(supabase.from('fee_structures').select('*, fee_components(*)').eq('session_id', sessionId));
export const applyStructure = (id: string, includePast: boolean) => rpc<number>('apply_fee_structure', { p_structure: id, p_include_past: includePast });
