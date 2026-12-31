import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { admitStudent, classRequests, currentEnrollment, listStudents, removeStudent, reviewRequest, updateStudent } from '../../services/students';
import { listDiscounts } from '../../services/fees';
import { useClasses, useSessions } from '../../hooks/useLookups';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Filters, FilterSelect, PageHeader, Query, Tabs, useConfirm } from '../../components/ui';
import { DataTable, type Column } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { nullable, personalFields, placementFields } from './studentFields';
import { fmtDate, today } from '../../utils/format';
import type { Student } from '../../types';

export default function Students() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'requests' ? 'Class requests' : 'Students';
  const q = useQuery({ queryKey: ['students'], queryFn: listStudents });
  const requests = useQuery({ queryKey: ['class-requests'], queryFn: classRequests });
  const discounts = useQuery({ queryKey: ['discounts'], queryFn: listDiscounts }).data ?? [];
  const { classes } = useClasses();
  const { sessions, current } = useSessions();
  const [session, setSession] = useState(''); const [cls, setCls] = useState(''); const [section, setSection] = useState(''); const [status, setStatus] = useState('');
  const [archived, setArchived] = useState('');
  const [adding, setAdding] = useState(false); const [editing, setEditing] = useState<Student | null>(null);
  const confirm = useConfirm();
  useEffect(() => { if (params.get('new')) { setAdding(true); setParams({}, { replace: true }); } }, [params, setParams]);
  useEffect(() => { if (current) setSession((s) => s || current.id); }, [current]);

  const admit = useAction(admitStudent, 'Student admitted');
  const update = useAction((v: { id: string; data: Record<string, unknown> }) => updateStudent(v.id, v.data), 'Student updated');
  const remove = useAction(removeStudent, undefined, (r) => import('sonner').then((m) => m.toast.success(r === 'deleted' ? 'Student deleted' : 'Student has history, so the record was archived')));
  const review = useAction((v: { id: string; ok: boolean }) => reviewRequest(v.id, v.ok), 'Request reviewed');

  const enr = (s: Student) => currentEnrollment(s, session || undefined);
  const rows = (q.data ?? []).filter((s) => {
    const e = enr(s);
    return (archived ? !!s.archived_at : !s.archived_at) && (!session || !!e) && (!cls || e?.class_id === cls) && (!section || e?.section_id === section) && (!status || s.status === status);
  });
  const columns: Column<Student>[] = [
    { header: 'Student ID', value: (s) => s.student_code },
    { header: 'Name', value: (s) => s.full_name, cell: (s) => <Link className="link" to={s.id}>{s.full_name}</Link> },
    { header: 'Admission No', value: (s) => s.admission_no },
    { header: "Father's name", value: (s) => s.father_name },
    { header: 'Class', value: (s) => { const e = enr(s); return e ? `${e.classes?.name} ${e.sections?.name}` : ''; } },
    { header: 'Roll', value: (s) => enr(s)?.roll_no },
    { header: 'Contact', value: (s) => s.guardian_contact },
    { header: 'Admitted', value: (s) => s.admission_date, cell: (s) => fmtDate(s.admission_date) },
    { header: 'Status', value: (s) => s.status, cell: (s) => <Badge value={s.status} /> },
  ];

  return (
    <>
      <PageHeader title="Students" actions={<Button icon={Plus} onClick={() => setAdding(true)} disabled={!current || !classes.length}>Admit student</Button>} />
      {!current && sessions !== undefined && <p className="mb-4 rounded-md bg-amber-50 p-3 text-amber-800">Create a <Link className="link" to="/admin/sessions">current academic session</Link> and <Link className="link" to="/admin/classes">classes</Link> before admitting students.</p>}
      <Tabs tabs={['Students', 'Class requests']} value={tab} onChange={(t) => setParams(t === 'Students' ? {} : { tab: 'requests' })} />
      {tab === 'Students' ? <>
        <Filters>
          <FilterSelect label="Session" value={session} onChange={setSession} all="All sessions" options={sessions.map((s) => ({ value: s.id, label: s.name }))} />
          <FilterSelect label="Class" value={cls} onChange={(v) => { setCls(v); setSection(''); }} all="All classes" options={classes.map((c) => ({ value: c.id, label: c.name }))} />
          <FilterSelect label="Section" value={section} onChange={setSection} all="All sections" options={classes.find((c) => c.id === cls)?.sections.map((s) => ({ value: s.id, label: s.name })) ?? []} />
          <FilterSelect label="Status" value={status} onChange={setStatus} all="All statuses" options={['active', 'inactive', 'transferred', 'passed_out'].map((v) => ({ value: v, label: v.replace('_', ' ') }))} />
          <FilterSelect label="Records" value={archived} onChange={setArchived} all="Current" options={[{ value: '1', label: 'Archived' }]} />
        </Filters>
        <Card><Query q={q}>{() => <DataTable rows={rows} columns={columns} rowKey={(s) => s.id} exportName="students" initialSearch={params.get('q') ?? ''} actions={(s) => <>
          <Button small variant="ghost" aria-label="Edit" icon={Pencil} onClick={() => setEditing(s)} />
          {s.archived_at ? <Button small variant="secondary" onClick={() => update.mutate({ id: s.id, data: { archived_at: null } })}>Restore</Button>
            : <Button small variant="ghost" aria-label="Delete or archive" icon={Trash2} onClick={async () => { if (await confirm({ title: 'Remove student', message: `Remove ${s.full_name}? Records with fee or attendance history are archived, not deleted.`, danger: true, confirm: 'Remove' })) remove.mutate(s.id); }} />}
        </>} />}</Query></Card>
      </> : (
        <Card><Query q={requests}>{(list) => <DataTable rows={list} rowKey={(r) => r.id} empty="No pending requests" columns={[
          { header: 'Student', value: (r) => r.students.full_name, cell: (r) => <Link className="link" to={r.student_id}>{r.students.full_name}</Link> },
          { header: 'Class', value: (r) => `${r.classes?.name} ${r.sections?.name}` },
          { header: 'Request', value: (r) => (r.is_official ? 'Remove from class' : 'New student added by teacher') },
          { header: 'Reason', value: (r) => r.removal_reason },
        ]} actions={(r) => <>
          <Button small icon={Check} onClick={async () => { if (await confirm({ title: 'Approve request', message: r.is_official ? 'Withdraw this student from the class? Unpaid fees for later months are cancelled.' : 'Enroll this student officially? Fees will be charged from this month.' })) review.mutate({ id: r.id, ok: true }); }}>Approve</Button>
          <Button small variant="secondary" icon={X} onClick={async () => { if (await confirm({ title: 'Reject request', message: r.is_official ? 'Keep the student in this class?' : 'Delete the student the teacher added?', danger: true })) review.mutate({ id: r.id, ok: false }); }}>Reject</Button>
        </>} />}</Query></Card>
      )}

      {adding && current && <FormModal title="Admit student" onClose={() => setAdding(false)} submit="Admit"
        initial={{ admission_date: today(), is_new_admission: true }}
        fields={[...personalFields, { name: 'admission_no', label: 'Admission number', hint: 'Leave blank to generate' }, ...placementFields(classes, discounts), { name: 'is_new_admission', label: 'New admission (charge admission fee)', type: 'checkbox' }]}
        note={`The student will be enrolled in session ${current.name}. Student ID is generated automatically.`}
        onSubmit={(v) => admit.mutateAsync({ ...v, session_id: current.id })} />}
      {editing && <FormModal title="Edit student" onClose={() => setEditing(null)} initial={editing as unknown as Record<string, unknown>}
        fields={[...personalFields, { name: 'admission_no', label: 'Admission number', required: true }, { name: 'status', label: 'Status', type: 'select', required: true, options: ['active', 'inactive', 'transferred', 'passed_out'].map((v) => ({ value: v, label: v.replace('_', ' ') })) }]}
        onSubmit={(v) => update.mutateAsync({ id: editing.id, data: nullable(v) })} />}
    </>
  );
}
