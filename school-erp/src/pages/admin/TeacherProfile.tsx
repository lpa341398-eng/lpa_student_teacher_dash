import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { accountAction, employmentHistory, getTeacher, listAssignments, setTeacherSubjects, updateProfile, updateTeacher } from '../../services/staff';
import { deleteRow, saveRow } from '../../services/academics';
import { listPayments, listRecords, structureHistory } from '../../services/salary';
import { summarise, teacherAttendance } from '../../services/attendance';
import { useClasses, useSessions, useSubjects } from '../../hooks/useLookups';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, PageHeader, Query, Tabs, useConfirm } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { Details, Photo } from '../../components/Photo';
import { ActivateButton, ResetPasswordButton } from './accountControls';
import { fmtDate, fmtMonth, inr, thisMonth, today } from '../../utils/format';

const TABS = ['Profile', 'Classes & Subjects', 'Attendance', 'Salary', 'Employment History'];

export default function TeacherProfile() {
  const { id = '' } = useParams();
  const [tab, setTab] = useState(TABS[0]);
  const [modal, setModal] = useState<'edit' | 'assign' | 'salary' | null>(null);
  const q = useQuery({ queryKey: ['teacher', id], queryFn: () => getTeacher(id) });
  const assignments = useQuery({ queryKey: ['assignments', 'teacher', id], queryFn: () => listAssignments({ teacher_id: id }) });
  const marks = useQuery({ queryKey: ['teacher-attendance', id], queryFn: () => teacherAttendance({ teacherId: id, from: '2000-01-01', to: today() }) });
  const salaries = useQuery({ queryKey: ['salary-structures', id], queryFn: () => structureHistory(id) });
  const records = useQuery({ queryKey: ['salary-records', id], queryFn: () => listRecords({ teacherId: id }) });
  const payments = useQuery({ queryKey: ['salary-payments', id], queryFn: () => listPayments({ teacherId: id }) });
  const history = useQuery({ queryKey: ['employment', id], queryFn: () => employmentHistory(id) });
  const { classes } = useClasses(); const { sessions, current } = useSessions(); const subjects = useSubjects();
  const confirm = useConfirm();
  const save = useAction(async (v: Record<string, any>) => {
    const t = q.data!;
    await updateProfile(t.profile_id, { full_name: v.full_name, phone: v.phone });
    await updateTeacher(id, { address: v.address, qualification: v.qualification, joining_date: v.joining_date });
    await setTeacherSubjects(id, v.subject_ids);
    if (v.email.toLowerCase() !== t.profiles.email) await accountAction(t.profile_id, 'change_email', { email: v.email });
  }, 'Teacher updated');
  const assign = useAction((v: Record<string, any>) => saveRow('teacher_class_assignments', { teacher_id: id, session_id: v.session_id, class_id: v.class_id, section_id: v.section_id || null, subject_id: v.subject_id || null, is_class_teacher: v.is_class_teacher }), 'Class assigned');
  const unassign = useAction((a: string) => deleteRow('teacher_class_assignments', a), 'Assignment removed');
  const setSalary = useAction(async (v: Record<string, any>) => {
    const effective_from = `${v.month}-01`;
    const existing = salaries.data?.find((s) => s.effective_from === effective_from);
    await saveRow('salary_structures', { teacher_id: id, monthly_salary: Number(v.monthly_salary), effective_from, note: v.note || null }, existing?.id);
  }, 'Salary saved');
  const att = summarise(marks.data ?? []);

  return (
    <Query q={q}>{(t) => (
      <>
        <div className="mb-4 flex items-center gap-4">
          <Photo path={t.photo_path} name={t.profiles.full_name} upload={{ kind: 'teachers', id }} />
          <div className="flex-1"><PageHeader title={t.profiles.full_name} subtitle={`${t.teacher_code} · ${t.profiles.email}`} actions={<>
            <Badge value={t.profiles.is_active ? 'active' : 'inactive'} /><Button variant="secondary" icon={Pencil} onClick={() => setModal('edit')}>Edit</Button>
            <ResetPasswordButton profile={t.profiles} /><ActivateButton profile={t.profiles} /></>} /></div>
        </div>
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {tab === 'Profile' && <Card><Details items={[['Phone', t.profiles.phone], ['Qualification', t.qualification], ['Date of joining', fmtDate(t.joining_date)], ['Date of leaving', fmtDate(t.leaving_date)], ['Current salary', salaries.data?.find((s) => s.effective_from <= today()) ? inr(salaries.data.find((s) => s.effective_from <= today())!.monthly_salary) : 'Not set'], ['Subjects', t.teacher_subjects.map((s) => s.subjects.name).join(', ')], ['Address', t.address]]} /></Card>}
        {tab === 'Classes & Subjects' && <Card title="Class assignments" actions={<Button small icon={Plus} onClick={() => setModal('assign')}>Assign class</Button>}>
          <Query q={assignments}>{(rows) => <DataTable rows={rows} rowKey={(a) => a.id} search={false} empty="No classes assigned" columns={[
            { header: 'Session', value: (a) => a.academic_sessions.name }, { header: 'Class', value: (a) => a.classes.name }, { header: 'Section', value: (a) => a.sections?.name ?? 'All sections' },
            { header: 'Subject', value: (a) => a.subjects?.name }, { header: 'Class teacher', value: (a) => (a.is_class_teacher ? 'Yes' : 'No') },
          ]} actions={(a) => <Button small variant="ghost" icon={Trash2} aria-label="Remove assignment" onClick={async () => { if (await confirm({ title: 'Remove assignment', message: 'The teacher will lose access to this class.', danger: true })) unassign.mutate(a.id); }} />} />}</Query>
        </Card>}
        {tab === 'Attendance' && <Card title={`${att.percent}% · Present ${att.present} · Absent ${att.absent} · Half day ${att.half_day} · Leave ${att.leave}`}>
          <Query q={marks}>{(rows) => <DataTable rows={[...rows].reverse()} rowKey={(r) => r.date} exportName={`attendance-${t.teacher_code}`} columns={[
            { header: 'Date', value: (r) => r.date, cell: (r) => fmtDate(r.date) }, { header: 'Status', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> }, { header: 'Remarks', value: (r) => r.remarks }]} />}</Query>
        </Card>}
        {tab === 'Salary' && <div className="space-y-4">
          <Card title="Salary structure history" actions={<Button small icon={Plus} onClick={() => setModal('salary')}>Set / update salary</Button>}>
            <Query q={salaries}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} search={false} empty="No salary set" columns={[
              { header: 'Effective from', value: (r) => r.effective_from, cell: (r) => fmtMonth(r.effective_from) }, { header: 'Monthly salary', right: true, value: (r) => Number(r.monthly_salary), cell: (r) => inr(r.monthly_salary) }, { header: 'Note', value: (r) => r.note }]} />}</Query>
          </Card>
          <Card title="Monthly salary records"><Query q={records}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} search={false} columns={[
            { header: 'Month', value: (r) => r.salary_month, cell: (r) => fmtMonth(r.salary_month) }, { header: 'Net', right: true, value: (r) => Number(r.net_payable) },
            { header: 'Paid', right: true, value: (r) => Number(r.amount_paid) }, { header: 'Status', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> }]} />}</Query></Card>
          <Card title="Payment history"><Query q={payments}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} search={false} exportName={`salary-${t.teacher_code}`} columns={[
            { header: 'Payment No', value: (r) => r.payment_no }, { header: 'Date', value: (r) => r.payment_date, cell: (r) => fmtDate(r.payment_date) }, { header: 'Amount', right: true, value: (r) => Number(r.amount) },
            { header: 'Method', value: (r) => r.method_name }, { header: 'Reference', value: (r) => r.reference_no }, { header: 'Processed by', value: (r) => r.processed_by_name }]} />}</Query></Card>
        </div>}
        {tab === 'Employment History' && <Card><Query q={history}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} search={false} columns={[
          { header: 'Date', value: (r) => r.event_date, cell: (r) => fmtDate(r.event_date) }, { header: 'Event', value: (r) => r.event }, { header: 'Note', value: (r) => r.note }]} />}</Query></Card>}

        {modal === 'edit' && <FormModal title="Edit teacher" onClose={() => setModal(null)} onSubmit={(v) => save.mutateAsync(v)}
          initial={{ ...t, full_name: t.profiles.full_name, email: t.profiles.email, phone: t.profiles.phone, subject_ids: t.teacher_subjects.map((s) => s.subject_id) }}
          fields={[{ name: 'full_name', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'phone', label: 'Phone number' }, { name: 'qualification', label: 'Qualification' },
            { name: 'joining_date', label: 'Date of joining', type: 'date', required: true }, { name: 'address', label: 'Address', type: 'textarea' }, { name: 'subject_ids', label: 'Subjects', type: 'multi', options: subjects.map((s) => ({ value: s.id, label: s.name })) }]} />}
        {modal === 'assign' && <FormModal title="Assign class" onClose={() => setModal(null)} onSubmit={(v) => assign.mutateAsync(v)} initial={{ session_id: current?.id }} fields={[
          { name: 'session_id', label: 'Session', type: 'select', required: true, options: sessions.map((s) => ({ value: s.id, label: s.name })) },
          { name: 'class_id', label: 'Class', type: 'select', required: true, options: classes.map((c) => ({ value: c.id, label: c.name })) },
          { name: 'section_id', label: 'Section (blank = all)', type: 'select', options: (v) => classes.find((c) => c.id === v.class_id)?.sections.map((s) => ({ value: s.id, label: s.name })) ?? [] },
          { name: 'subject_id', label: 'Subject', type: 'select', options: subjects.map((s) => ({ value: s.id, label: s.name })) },
          { name: 'is_class_teacher', label: 'Class teacher', type: 'checkbox' }]} />}
        {modal === 'salary' && <FormModal title="Set monthly salary" onClose={() => setModal(null)} onSubmit={(v) => setSalary.mutateAsync(v)} initial={{ month: thisMonth() }} note="Applies to salary records generated for this month and later. Existing records do not change."
          fields={[{ name: 'monthly_salary', label: 'Monthly salary (₹)', type: 'number', required: true }, { name: 'month', label: 'Effective from', type: 'month', required: true }, { name: 'note', label: 'Note' }]} />}
      </>
    )}</Query>
  );
}
