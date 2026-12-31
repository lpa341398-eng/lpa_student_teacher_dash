# Architecture

## Layers
`pages` → `services` (all Supabase calls) → PostgreSQL. `components` are shared UI, `contexts` holds auth,
`hooks` shared query and mutation behaviour, `utils` formatting, export and receipt PDF.

## Data model
| Area | Tables |
|---|---|
| People | profiles (role, active flag, permissions), teachers, accountants, students, teacher_employment_history |
| Academics | academic_sessions, classes, sections, subjects, teacher_subjects, teacher_class_assignments, student_enrollments |
| Fees | fee_structures → fee_components; fee_dues (one row per student, month, charge); fee_transactions → fee_payment_allocations → fee_dues; fee_discounts; payment_methods |
| Salary | salary_structures → salary_records (one per teacher per month) → salary_payments, salary_adjustments |
| Attendance | student_attendance, teacher_attendance (unique per person per date) |
| System | school_settings, audit_logs, counters |

A student has one row in `students` and one `student_enrollments` row per session or class move, so history survives.

## Security
- Roles live in `profiles`, never in user metadata. No API call can change a role.
- RLS is on for every table. Money, attendance and enrollment tables have no write grant at all; they change only
  through database functions that check the caller, run in one transaction and write the audit log.
- Teachers never read the `students` table directly. `teacher_students()` returns only their assigned classes in the
  current session, and hides contact fields when Settings says so.
- Every policy checks `is_active`, so deactivation applies to the next request even with a live session.
- The secret key exists only inside Edge Functions.
- Accountant permissions (collect, discount, charges, refund, salary) are enforced in the database.
  `view_reports` only hides the Reports screen: accountants can still see the underlying fee records they work with.

## Business rules
- **Teacher add/remove** changes the class list at once but is billed or withdrawn only after admin approval
  (Students → Class requests).
- **Dues** are generated from the class fee structure from the student's joining month to the session end.
  Admission fee applies to new admissions; transport fee to students marked as using transport.
  Yearly and one-time charges fall in the chosen month.
- **Editing a charge** recalculates unpaid dues from the current month. "Re-apply to all unpaid" includes past months.
- **Late fee** is one flat charge per month whose tuition is overdue.
- **Overdue** means past the due day and not fully paid. Pending totals and defaulters count overdue dues only.
- **Refunds** reopen the refunded amount as payable. **Void** (admin) reverses an untouched receipt so it can be
  collected again. Method or reference mistakes can be corrected in place. All keep the original record.
- **Advance payment**: any future month of an enrolled session can be paid.
- **Retries** carry an idempotency key, so a double click or network retry never charges twice.

## Adding to the database later
Add a new numbered migration; do not edit ones already pushed.
