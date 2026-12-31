export type Role = 'admin' | 'accountant' | 'teacher';
export type AttendanceStatus = 'present' | 'absent' | 'half_day' | 'leave';
export type StudentStatus = 'active' | 'inactive' | 'transferred' | 'passed_out';
export type Permission = 'collect_fees' | 'apply_discount' | 'add_charges' | 'refund' | 'process_salary' | 'view_reports';

export interface Profile { id: string; role: Role; full_name: string; email: string; phone: string | null; is_active: boolean; permissions: Partial<Record<Permission, boolean>> }
export interface Session { id: string; name: string; start_date: string; end_date: string; is_current: boolean }
export interface Section { id: string; class_id: string; name: string; capacity: number | null }
export interface SchoolClass { id: string; name: string; sort_order: number; capacity: number | null; status: 'active' | 'completed' | 'archived'; sections: Section[] }
export interface Subject { id: string; name: string; code: string | null }
export interface Enrollment {
  id: string; student_id: string; session_id: string; class_id: string; section_id: string; roll_no: number | null; status: string;
  enrolled_on: string; ended_on: string | null; uses_transport: boolean; discount_id: string | null; is_official: boolean;
  removed_at: string | null; removal_reason: string | null;
  classes?: { name: string }; sections?: { name: string }; academic_sessions?: { name: string; is_current: boolean };
}
export interface Student {
  id: string; student_code: string; admission_no: string; full_name: string; father_name: string | null; mother_name: string | null;
  date_of_birth: string | null; gender: string | null; mobile: string | null; guardian_contact: string | null; email: string | null;
  address: string | null; admission_date: string; status: StudentStatus; photo_path: string | null; archived_at: string | null;
  student_enrollments?: Enrollment[];
}
export interface Teacher {
  id: string; profile_id: string; teacher_code: string; address: string | null; joining_date: string; leaving_date: string | null;
  qualification: string | null; photo_path: string | null; profiles: Profile; teacher_subjects: { subject_id: string; subjects: { name: string } }[];
}
export interface Settings {
  school_name: string; address: string; phone: string; email: string; logo_path: string | null; allow_partial_payment: boolean;
  max_discount_percent: number; teacher_can_view_salary: boolean; teacher_can_view_contacts: boolean; teacher_editable_fields: string[];
}
export interface PaymentMethod { id: string; name: string; requires_reference: boolean; is_active: boolean }
export interface Discount { id: string; name: string; kind: 'percent' | 'fixed'; value: number; applies_to: 'tuition' | 'all'; is_active: boolean }
export interface LedgerRow {
  due_id: string; session_id: string; session_name: string; period_month: string; description: string; charge_key: string;
  amount: number; discount: number; paid_amount: number; balance: number; due_date: string; status: 'paid' | 'partial' | 'overdue' | 'upcoming';
}
export interface Allocation { id: string; period_month: string; description: string; amount: number; discount: number; source_allocation_id: string | null }
export interface FeeTxn {
  id: string; txn_no: string; receipt_no: string; type: 'payment' | 'refund' | 'reversal'; status: string; student_id: string; session_id: string;
  class_id: string; student_name: string; admission_no: string; class_name: string; section_name: string; session_name: string;
  payment_method_id: string; method_name: string; reference_no: string | null; discount_amount: number; additional_amount: number;
  total_amount: number; remarks: string | null; collected_by_name: string; paid_at: string; paid_on: string; original_id: string | null;
  fee_payment_allocations?: Allocation[];
}
export interface FeeStudent { id: string; student_code: string; admission_no: string; full_name: string; father_name: string | null; guardian_contact: string | null; status: string; class_name: string; section_name: string; roll_no: number | null }
export interface Defaulter { student_id: string; student_code: string; admission_no: string; full_name: string; guardian_contact: string | null; class_name: string; section_name: string; session_name: string; pending_months: string[]; pending_amount: number; last_payment: string | null; status: 'partial' | 'unpaid' }
export interface SalaryRecord { id: string; teacher_id: string; teacher_code: string; teacher_name: string; salary_month: string; base_salary: number; bonus: number; deduction: number; net_payable: number; amount_paid: number; status: 'pending' | 'partially_paid' | 'paid'; last_payment_date: string | null }
export interface SalaryPayment { id: string; record_id: string; teacher_id: string; payment_no: string; amount: number; payment_date: string; method_name: string; reference_no: string | null; processed_by_name: string; salary_records?: { salary_month: string; teacher_name: string; teacher_code: string } }
export interface AuditLog { id: number; user_id: string | null; user_role: Role | null; user_name: string | null; action: string; entity_type: string; entity_id: string | null; details: Record<string, unknown>; created_at: string }
export interface TeacherStudent {
  id: string; student_code: string; admission_no: string; full_name: string; father_name: string | null; mother_name: string | null;
  date_of_birth: string | null; gender: string | null; mobile: string | null; guardian_contact: string | null; email: string | null; address: string | null;
  photo_path: string | null; class_id: string; class_name: string; section_id: string; section_name: string; roll_no: number | null;
  is_official: boolean; removed_at: string | null; added_on: string;
}
export interface TeacherClass { class_id: string; class_name: string; section_id: string; section_name: string; subjects: string | null; is_class_teacher: boolean; student_count: number }
