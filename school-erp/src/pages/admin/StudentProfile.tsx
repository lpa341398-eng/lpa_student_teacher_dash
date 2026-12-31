import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Repeat } from 'lucide-react';
import { currentEnrollment, getStudent, setEnrollment, updateStudent } from '../../services/students';
import { ledger, listDiscounts, listTransactions } from '../../services/fees';
import { studentAttendance, summarise } from '../../services/attendance';
import { useClasses, useSessions } from '../../hooks/useLookups';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, PageHeader, Query, Stat, Tabs } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { Details, Photo } from '../../components/Photo';
import { ReceiptActions } from '../shared/Receipts';
import { nullable, personalFields, placementFields } from './studentFields';
import { fmtDate, fmtMonth, inr, titleCase, today } from '../../utils/format';

const TABS = ['Overview', 'Personal Information', 'Class Information', 'Fee History', 'Attendance', 'Academic History'];

export default function StudentProfile() {
  const { id = '' } = useParams();
  const [tab, setTab] = useState(TABS[0]);
  const [edit, setEdit] = useState<'personal' | 'class' | null>(null);
  const q = useQuery({ queryKey: ['student', id], queryFn: () => getStudent(id) });
  const dues = useQuery({ queryKey: ['ledger', id], queryFn: () => ledger(id) });
  const txns = useQuery({ queryKey: ['transactions', { studentId: id }], queryFn: () => listTransactions({ studentId: id }) });
  const marks = useQuery({ queryKey: ['student-attendance', id], queryFn: () => studentAttendance({ studentId: id, from: '2000-01-01', to: today() }) });
  const discounts = useQuery({ queryKey: ['discounts'], queryFn: listDiscounts }).data ?? [];
  const { classes } = useClasses();
  const { current } = useSessions();
  const update = useAction((v: Record<string, unknown>) => updateStudent(id, v), 'Student updated');
  const move = useAction(setEnrollment, 'Class details saved');
  const pending = (dues.data ?? []).filter((d) => d.balance > 0 && d.due_date < today()).reduce((n, d) => n + Number(d.balance), 0);
  const att = summarise(marks.data ?? []);

  return (
    <Query q={q}>{(s) => {
      const e = currentEnrollment(s);
      const cur = current ? s.student_enrollments?.find((x) => x.session_id === current.id && x.status === 'active') : undefined;
      return (
        <>
          <div className="mb-4 flex items-center gap-4">
            <Photo path={s.photo_path} name={s.full_name} upload={{ kind: 'students', id }} />
            <div className="flex-1"><PageHeader title={s.full_name} subtitle={`${s.student_code} · ${s.admission_no}${e ? ` · ${e.classes?.name} ${e.sections?.name}` : ''}`}
              actions={<><Badge value={s.status} /><Button variant="secondary" icon={Pencil} onClick={() => setEdit('personal')}>Edit</Button><Button variant="secondary" icon={Repeat} disabled={!current || s.status !== 'active'} onClick={() => setEdit('class')}>Change class</Button></>} /></div>
          </div>
          <Tabs tabs={TABS} value={tab} onChange={setTab} />
          {tab === 'Overview' && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Overdue fees" value={dues.isLoading ? '…' : inr(pending)} tone={pending ? 'text-red-700' : 'text-slate-900'} />
            <Stat label="Total paid" value={inr((txns.data ?? []).reduce((n, t) => n + Number(t.total_amount), 0))} />
            <Stat label="Attendance" value={att.total ? `${att.percent}%` : '—'} hint={`${att.total} days marked`} />
            <Stat label="Roll number" value={e?.roll_no ?? '—'} />
          </div>}
          {tab === 'Personal Information' && <Card><Details items={[["Father's name", s.father_name], ["Mother's name", s.mother_name], ['Date of birth', fmtDate(s.date_of_birth)], ['Gender', titleCase(s.gender)], ['Mobile', s.mobile], ['Guardian contact', s.guardian_contact], ['Email', s.email], ['Address', s.address], ['Admission date', fmtDate(s.admission_date)]]} /></Card>}
          {tab === 'Class Information' && <Card><Details items={[['Session', e?.academic_sessions?.name], ['Class', e?.classes?.name], ['Section', e?.sections?.name], ['Roll number', e?.roll_no], ['Transport', e?.uses_transport ? 'Yes' : 'No'], ['Discount', discounts.find((d) => d.id === e?.discount_id)?.name ?? 'None'], ['Enrolled on', fmtDate(e?.enrolled_on)], ['Enrollment status', titleCase(e?.status)]]} /></Card>}
          {tab === 'Fee History' && <div className="space-y-4">
            <Card title="Fees by month (paid and pending)"><Query q={dues}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.due_id} exportName={`fees-${s.admission_no}`} columns={[
              { header: 'Session', value: (r) => r.session_name }, { header: 'Month', value: (r) => r.period_month, cell: (r) => fmtMonth(r.period_month) },
              { header: 'Particulars', value: (r) => r.description }, { header: 'Amount', right: true, value: (r) => Number(r.amount) },
              { header: 'Discount', right: true, value: (r) => Number(r.discount) }, { header: 'Paid', right: true, value: (r) => Number(r.paid_amount) },
              { header: 'Balance', right: true, value: (r) => Number(r.balance) }, { header: 'Status', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> },
            ]} />}</Query></Card>
            <Card title="Receipts"><Query q={txns}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} search={false} empty="No payments yet" columns={[
              { header: 'Receipt', value: (r) => r.receipt_no }, { header: 'Date', value: (r) => r.paid_on, cell: (r) => fmtDate(r.paid_on) },
              { header: 'Method', value: (r) => r.method_name }, { header: 'Amount', right: true, value: (r) => Number(r.total_amount), cell: (r) => inr(r.total_amount) },
              { header: 'Status', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> },
            ]} actions={(t) => <ReceiptActions txn={t} />} />}</Query></Card>
          </div>}
          {tab === 'Attendance' && <Card title={`Present ${att.present} · Absent ${att.absent} · Half day ${att.half_day} · Leave ${att.leave}`}><Query q={marks}>{(rows) => <DataTable rows={[...rows].reverse()} rowKey={(r) => r.date} exportName={`attendance-${s.admission_no}`} columns={[
            { header: 'Date', value: (r) => r.date, cell: (r) => fmtDate(r.date) }, { header: 'Status', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> }, { header: 'Remarks', value: (r) => r.remarks },
          ]} />}</Query></Card>}
          {tab === 'Academic History' && <Card><DataTable rows={[...(s.student_enrollments ?? [])].sort((a, b) => b.enrolled_on.localeCompare(a.enrolled_on))} rowKey={(r) => r.id} search={false} columns={[
            { header: 'Session', value: (r) => r.academic_sessions?.name }, { header: 'Class', value: (r) => `${r.classes?.name} ${r.sections?.name}` }, { header: 'Roll', value: (r) => r.roll_no },
            { header: 'From', value: (r) => r.enrolled_on, cell: (r) => fmtDate(r.enrolled_on) }, { header: 'To', value: (r) => r.ended_on, cell: (r) => fmtDate(r.ended_on) },
            { header: 'Outcome', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> },
          ]} /></Card>}
          {edit === 'personal' && <FormModal title="Edit student" fields={personalFields} initial={s as unknown as Record<string, unknown>} onClose={() => setEdit(null)} onSubmit={(v) => update.mutateAsync(nullable(v))} />}
          {edit === 'class' && current && <FormModal title={`Class details for ${current.name}`} fields={placementFields(classes, discounts)} initial={(cur ?? {}) as unknown as Record<string, unknown>} onClose={() => setEdit(null)}
            note="Changing class keeps the old enrollment in history. Unpaid fees from this month are recalculated."
            onSubmit={(v) => move.mutateAsync({ student: id, session: current.id, cls: v.class_id, section: v.section_id, roll: v.roll_no ? Number(v.roll_no) : null, transport: v.uses_transport, discount: v.discount_id || null })} />}
        </>
      );
    }}</Query>
  );
}
