import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { createUser, listAssignments, listTeachers } from '../../services/staff';
import { useSessions, useSubjects } from '../../hooks/useLookups';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, PageHeader, Query } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { ActivateButton, ResetPasswordButton } from './accountControls';
import { fmtDate, today } from '../../utils/format';

export default function Teachers() {
  const q = useQuery({ queryKey: ['teachers'], queryFn: listTeachers });
  const { current } = useSessions();
  const assignments = useQuery({ queryKey: ['assignments', current?.id], queryFn: () => listAssignments({ session_id: current!.id }), enabled: !!current }).data ?? [];
  const subjects = useSubjects();
  const [adding, setAdding] = useState(false);
  const create = useAction(createUser, 'Teacher account created');
  return (
    <>
      <PageHeader title="Teachers" actions={<Button icon={Plus} onClick={() => setAdding(true)}>Add teacher</Button>} />
      <Card><Query q={q}>{(rows) => <DataTable rows={rows} rowKey={(t) => t.id} exportName="teachers" columns={[
        { header: 'Teacher ID', value: (t) => t.teacher_code },
        { header: 'Name', value: (t) => t.profiles.full_name, cell: (t) => <Link className="link" to={t.id}>{t.profiles.full_name}</Link> },
        { header: 'Email', value: (t) => t.profiles.email }, { header: 'Phone', value: (t) => t.profiles.phone },
        { header: 'Subjects', value: (t) => t.teacher_subjects.map((s) => s.subjects.name).join(', ') },
        { header: 'Classes', value: (t) => [...new Set(assignments.filter((a) => a.teacher_id === t.id).map((a) => `${a.classes.name}${a.sections ? ` ${a.sections.name}` : ''}`))].join(', ') },
        { header: 'Joined', value: (t) => t.joining_date, cell: (t) => fmtDate(t.joining_date) },
        { header: 'Status', value: (t) => (t.profiles.is_active ? 'active' : 'inactive'), cell: (t) => <Badge value={t.profiles.is_active ? 'active' : 'inactive'} /> },
      ]} actions={(t) => <><ResetPasswordButton profile={t.profiles} /><ActivateButton profile={t.profiles} /></>} />}</Query></Card>
      {adding && <FormModal title="Add teacher" submit="Create account" onClose={() => setAdding(false)} initial={{ joining_date: today() }}
        note="Creates a sign-in for the teacher. Share the temporary password privately." onSubmit={(v) => create.mutateAsync({ ...v, role: 'teacher' })}
        fields={[
          { name: 'full_name', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true },
          { name: 'password', label: 'Temporary password', type: 'password', required: true }, { name: 'phone', label: 'Phone number', required: true },
          { name: 'joining_date', label: 'Date of joining', type: 'date', required: true }, { name: 'qualification', label: 'Qualification' },
          { name: 'monthly_salary', label: 'Monthly salary (₹)', type: 'number' }, { name: 'address', label: 'Address', type: 'textarea' },
          { name: 'subject_ids', label: 'Subjects', type: 'multi', options: subjects.map((s) => ({ value: s.id, label: s.name })) },
        ]} />}
    </>
  );
}
