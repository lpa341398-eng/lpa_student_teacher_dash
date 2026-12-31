import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Eye, Pencil, Plus, UserMinus, UserPlus } from 'lucide-react';
import { myActivity, myClasses, myStudents, schoolInfo, teacherAddStudent, teacherSetRemoved, teacherUpdateStudent } from '../../services/portal';
import { getTeacher } from '../../services/staff';
import { listPayments, listRecords, structureHistory } from '../../services/salary';
import { studentAttendance, summarise, teacherAttendance } from '../../services/attendance';
import { supabase } from '../../lib/supabase';
import { must } from '../../services/db';
import { useAuth } from '../../contexts/AuthContext';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Empty, Filters, FilterInput, FilterSelect, Modal, PageHeader, Query, Stat } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { Details, Photo } from '../../components/Photo';
import { fmtDate, fmtDateTime, fmtMonth, inr, thisMonth, titleCase } from '../../utils/format';
import type { TeacherStudent } from '../../types';

const useMyClasses = () => useQuery({ queryKey: ['my-classes'], queryFn: myClasses });
const useMyStudents = () => useQuery({ queryKey: ['my-students'], queryFn: myStudents });
const useActivity = () => { const { profile } = useAuth(); return useQuery({ queryKey: ['my-activity', profile!.id], queryFn: () => myActivity(profile!.id) }); };
const state = (s: TeacherStudent) => (!s.is_official ? 'Awaiting approval' : s.removed_at ? 'Removal requested' : 'Enrolled');
const what = (action: string) => titleCase(action.replace('auth.login', 'signed in'));

export function TeacherDashboard() {
  const classes = useMyClasses(), students = useMyStudents(), activity = useActivity();
  const list = (students.data ?? []).filter((s) => !s.removed_at);
  return (
    <>
      <PageHeader title="Dashboard" />
      <Query q={classes}>{(c) => <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2"><Stat label="Assigned class-sections" value={c.length} /><Stat label="Students in my classes" value={list.length} /></div>
        <Card title="Class-wise student count">{c.length ? <ul className="divide-y">{c.map((x) => <li key={x.section_id} className="flex justify-between px-4 py-2.5"><span className="font-medium">{x.class_name} - {x.section_name}</span><span>{x.student_count} students</span></li>)}</ul> : <Empty title="No classes assigned for the current session" hint="Ask the administrator to assign you." />}</Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Recent student additions">{list.length ? <ul className="divide-y">{[...list].sort((a, b) => b.added_on.localeCompare(a.added_on)).slice(0, 6).map((s) => <li key={s.id} className="flex justify-between px-4 py-2.5"><span>{s.full_name}</span><span className="text-slate-500">{s.class_name} {s.section_name} · {fmtDate(s.added_on)}</span></li>)}</ul> : <Empty />}</Card>
          <Card title="Recent activities" actions={<Link className="link text-xs" to="/teacher/activity">View all</Link>}><Query q={activity}>{(a) => a.length ? <ul className="divide-y">{a.slice(0, 6).map((l) => <li key={l.id} className="flex justify-between px-4 py-2.5"><span>{what(l.action)}</span><span className="text-slate-500">{fmtDateTime(l.created_at)}</span></li>)}</ul> : <Empty />}</Query></Card>
        </div>
      </div>}</Query>
    </>
  );
}

export function TeacherProfilePage() {
  const { profile } = useAuth();
  const me = useQuery({ queryKey: ['me-teacher'], queryFn: async () => {
    const row = await must<{ id: string }>(supabase.from('teachers').select('id').eq('profile_id', profile!.id).single());
    return getTeacher(row.id);
  } });
  const info = useQuery({ queryKey: ['school'], queryFn: schoolInfo }).data;
  const id = me.data?.id, show = !!id && !!info?.teacher_can_view_salary;
  const structures = useQuery({ queryKey: ['salary-structures', id], queryFn: () => structureHistory(id!), enabled: show });
  const records = useQuery({ queryKey: ['salary-records', id], queryFn: () => listRecords({ teacherId: id }), enabled: show });
  const payments = useQuery({ queryKey: ['salary-payments', id], queryFn: () => listPayments({ teacherId: id }), enabled: show });
  return (
    <Query q={me}>{(t) => (
      <>
        <div className="mb-4 flex items-center gap-4"><Photo path={t.photo_path} name={t.profiles.full_name} /><PageHeader title={t.profiles.full_name} subtitle={t.teacher_code} /></div>
        <Card><Details items={[['Email', t.profiles.email], ['Phone', t.profiles.phone], ['Qualification', t.qualification], ['Date of joining', fmtDate(t.joining_date)], ['Subjects', t.teacher_subjects.map((s) => s.subjects.name).join(', ')], ['Address', t.address]]} /></Card>
        {show && <div className="mt-4 space-y-4">
          <Card title={`My salary${structures.data?.[0] ? `: ${inr(structures.data[0].monthly_salary)} per month` : ''}`}><Query q={records}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} search={false} columns={[
            { header: 'Month', value: (r) => r.salary_month, cell: (r) => fmtMonth(r.salary_month) }, { header: 'Net', right: true, value: (r) => Number(r.net_payable) }, { header: 'Paid', right: true, value: (r) => Number(r.amount_paid) }, { header: 'Status', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> }]} />}</Query></Card>
          <Card title="My salary payments"><Query q={payments}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} search={false} columns={[
            { header: 'Date', value: (r) => r.payment_date, cell: (r) => fmtDate(r.payment_date) }, { header: 'Amount', right: true, value: (r) => Number(r.amount) }, { header: 'Method', value: (r) => r.method_name }]} />}</Query></Card>
        </div>}
      </>
    )}</Query>
  );
}

export function TeacherClasses() {
  const q = useMyClasses();
  return (
    <>
      <PageHeader title="My Classes" />
      <Query q={q}>{(c) => c.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{c.map((x) => <Card key={x.section_id} title={`${x.class_name} - ${x.section_name}`}>
        <div className="space-y-1 p-4"><p>{x.student_count} students</p><p className="text-slate-500">{x.subjects ?? 'No subject specified'}</p>{x.is_class_teacher && <Badge value="active" label="Class teacher" />}
          <p><Link className="link" to={`/teacher/students?section=${x.section_id}`}>View students</Link></p></div></Card>)}</div> : <Card><Empty title="No classes assigned" /></Card>}</Query>
    </>
  );
}

export function TeacherStudents() {
  const [params] = useSearchParams();
  const classes = useMyClasses().data ?? [];
  const q = useMyStudents();
  const info = useQuery({ queryKey: ['school'], queryFn: schoolInfo }).data;
  const [section, setSection] = useState(params.get('section') ?? '');
  const [dialog, setDialog] = useState<{ kind: 'add' } | { kind: 'view' | 'edit' | 'remove'; s: TeacherStudent } | null>(null);
  const add = useAction(teacherAddStudent, 'Student added. An admin will confirm the enrollment.');
  const edit = useAction((v: { id: string; data: Record<string, unknown> }) => teacherUpdateStudent(v.id, v.data), 'Student updated');
  const removal = useAction((v: { id: string; removed: boolean; reason?: string }) => teacherSetRemoved(v.id, v.removed, v.reason), 'Class list updated');
  const editable = info?.teacher_editable_fields ?? [];
  return (
    <>
      <PageHeader title="Students" actions={<Button icon={Plus} disabled={!classes.length} onClick={() => setDialog({ kind: 'add' })}>Add student</Button>} />
      <Filters><FilterSelect label="Class" value={section} onChange={setSection} all="All my classes" options={classes.map((c) => ({ value: c.section_id, label: `${c.class_name} - ${c.section_name}` }))} /></Filters>
      <Card><Query q={q}>{(rows) => <DataTable rows={rows.filter((s) => !section || s.section_id === section)} rowKey={(s) => s.id} initialSearch={params.get('q') ?? ''} columns={[
        { header: 'Roll', value: (s) => s.roll_no }, { header: 'Name', value: (s) => s.full_name }, { header: 'Admission No', value: (s) => s.admission_no }, { header: 'Class', value: (s) => `${s.class_name} ${s.section_name}` },
        { header: "Father's name", value: (s) => s.father_name }, { header: 'Guardian contact', value: (s) => s.guardian_contact },
        { header: 'State', value: state, cell: (s) => <Badge value={state(s) === 'Enrolled' ? 'active' : 'pending'} label={state(s)} /> },
      ]} actions={(s) => <>
        <Button small variant="ghost" icon={Eye} aria-label={`View ${s.full_name}`} onClick={() => setDialog({ kind: 'view', s })} />
        {editable.length > 0 && <Button small variant="ghost" icon={Pencil} aria-label={`Edit ${s.full_name}`} onClick={() => setDialog({ kind: 'edit', s })} />}
        {s.removed_at ? <Button small variant="secondary" icon={UserPlus} onClick={() => removal.mutate({ id: s.id, removed: false })}>Restore</Button>
          : s.is_official && <Button small variant="ghost" icon={UserMinus} aria-label={`Remove ${s.full_name} from class`} title="Remove from class" onClick={() => setDialog({ kind: 'remove', s })} />}
      </>} />}</Query></Card>

      {dialog?.kind === 'view' && <Modal wide title={dialog.s.full_name} onClose={() => setDialog(null)}>
        <Photo path={dialog.s.photo_path} name={dialog.s.full_name} />
        <Details items={[['Student ID', dialog.s.student_code], ['Admission No', dialog.s.admission_no], ["Father's name", dialog.s.father_name], ["Mother's name", dialog.s.mother_name], ['Date of birth', fmtDate(dialog.s.date_of_birth)], ['Gender', titleCase(dialog.s.gender)], ['Mobile', dialog.s.mobile], ['Guardian contact', dialog.s.guardian_contact], ['Email', dialog.s.email], ['Address', dialog.s.address]]} /></Modal>}
      {dialog?.kind === 'edit' && <FormModal title={`Update ${dialog.s.full_name}`} onClose={() => setDialog(null)} initial={dialog.s as unknown as Record<string, unknown>}
        fields={editable.map((n) => ({ name: n, label: titleCase(n), type: n === 'address' ? 'textarea' as const : n === 'email' ? 'email' as const : 'text' as const }))}
        note={info?.teacher_can_view_contacts ? undefined : 'Current contact values are hidden. Only fields you fill in are changed.'}
        onSubmit={(v) => edit.mutateAsync({ id: dialog.s.id, data: info?.teacher_can_view_contacts ? v : Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '')) })} />}
      {dialog?.kind === 'remove' && <FormModal title={`Remove ${dialog.s.full_name} from class`} submit="Remove" onClose={() => setDialog(null)}
        note="The student is not deleted. An administrator reviews this before the official enrollment changes."
        fields={[{ name: 'reason', label: 'Reason', required: true }]} onSubmit={(v) => removal.mutateAsync({ id: dialog.s.id, removed: true, reason: v.reason })} />}
      {dialog?.kind === 'add' && <FormModal title="Add student to my class" onClose={() => setDialog(null)}
        fields={[{ name: 'section_id', label: 'Class', type: 'select', required: true, options: classes.map((c) => ({ value: c.section_id, label: `${c.class_name} - ${c.section_name}` })) },
          { name: 'full_name', label: 'Full name', required: true }, { name: 'father_name', label: "Father's name", required: true }, { name: 'mother_name', label: "Mother's name" },
          { name: 'date_of_birth', label: 'Date of birth', type: 'date' }, { name: 'gender', label: 'Gender', type: 'select', options: ['male', 'female', 'other'].map((v) => ({ value: v, label: titleCase(v) })) },
          { name: 'guardian_contact', label: 'Guardian contact', required: true }, { name: 'address', label: 'Address', type: 'textarea' }]}
        onSubmit={(v) => add.mutateAsync({ ...v, class_id: classes.find((c) => c.section_id === v.section_id)!.class_id })} />}
    </>
  );
}

export function TeacherAttendanceView() {
  const [month, setMonth] = useState(thisMonth);
  const [picked, setPicked] = useState('');
  const classes = useMyClasses().data ?? [];
  const students = useMyStudents().data ?? [];
  const section = picked || classes[0]?.section_id || '';
  const from = `${month}-01`, to = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10);
  const marks = useQuery({ queryKey: ['class-attendance', section, month], queryFn: () => studentAttendance({ from, to, sectionId: section }), enabled: !!section });
  const own = useQuery({ queryKey: ['own-attendance', month], queryFn: () => teacherAttendance({ from, to }) });
  const rows = students.filter((s) => s.section_id === section && s.is_official).map((s) => ({ id: s.id, name: s.full_name, roll: s.roll_no, ...summarise((marks.data ?? []).filter((m) => m.student_id === s.id)) }));
  const mine = summarise(own.data ?? []);
  return (
    <>
      <PageHeader title="Attendance View" subtitle="Read-only. Official attendance is marked by the administrator." />
      <Filters><FilterInput label="Month" type="month" value={month} onChange={(v) => v && setMonth(v)} /><FilterSelect label="Class" value={section} onChange={setPicked} options={classes.map((c) => ({ value: c.section_id, label: `${c.class_name} - ${c.section_name}` }))} /></Filters>
      <div className="mb-4 grid gap-3 sm:grid-cols-4"><Stat label="My attendance" value={mine.total ? `${mine.percent}%` : '—'} /><Stat label="Present" value={mine.present} /><Stat label="Absent" value={mine.absent} /><Stat label="Half day / Leave" value={`${mine.half_day} / ${mine.leave}`} /></div>
      <Card title="Student attendance"><Query q={{ ...marks, data: section ? marks.data : [], isLoading: !!section && marks.isLoading }}>{() => <DataTable rows={rows} rowKey={(r) => r.id} columns={[
        { header: 'Roll', value: (r) => r.roll }, { header: 'Name', value: (r) => r.name }, { header: 'Present', right: true, value: (r) => r.present }, { header: 'Absent', right: true, value: (r) => r.absent },
        { header: 'Half day', right: true, value: (r) => r.half_day }, { header: 'Leave', right: true, value: (r) => r.leave }, { header: 'Attendance %', right: true, value: (r) => (r.total ? r.percent : null) }]} />}</Query></Card>
    </>
  );
}

export function TeacherActivity() {
  const q = useActivity();
  return (
    <>
      <PageHeader title="My Activity" />
      <Card><Query q={q}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} columns={[
        { header: 'When', value: (r) => r.created_at, cell: (r) => fmtDateTime(r.created_at) }, { header: 'Activity', value: (r) => what(r.action) },
        { header: 'Details', value: (r) => String((r.details as { name?: string; reason?: string }).name ?? (r.details as { reason?: string }).reason ?? '') }]} />}</Query></Card>
    </>
  );
}
