import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { defaulters } from '../../services/fees';
import { useClasses, useSessions } from '../../hooks/useLookups';
import { useAuth } from '../../contexts/AuthContext';
import { Badge, Card, Filters, FilterInput, FilterSelect, PageHeader, Query, Stat } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { fmtDate, fmtMonth, inr } from '../../utils/format';

export default function Defaulters() {
  const { profile } = useAuth();
  const { classes } = useClasses(); const { sessions } = useSessions();
  const [f, setF] = useState({ session: '', cls: '', section: '', month: '', status: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v, ...(k === 'cls' ? { section: '' } : {}) }));
  const q = useQuery({ queryKey: ['defaulters', f], queryFn: () => defaulters(f) });
  return (
    <>
      {profile!.role !== 'admin' && <PageHeader title="Fee Defaulters" />}
      <Filters>
        <FilterSelect label="Session" value={f.session} onChange={set('session')} all="All sessions" options={sessions.map((s) => ({ value: s.id, label: s.name }))} />
        <FilterSelect label="Class" value={f.cls} onChange={set('cls')} all="All classes" options={classes.map((c) => ({ value: c.id, label: c.name }))} />
        <FilterSelect label="Section" value={f.section} onChange={set('section')} all="All sections" options={classes.find((c) => c.id === f.cls)?.sections.map((s) => ({ value: s.id, label: s.name })) ?? []} />
        <FilterInput label="Month" type="month" value={f.month} onChange={set('month')} />
        <FilterSelect label="Payment status" value={f.status} onChange={set('status')} all="All" options={[{ value: 'unpaid', label: 'Not paid' }, { value: 'partial', label: 'Partially paid' }]} />
      </Filters>
      <Query q={q}>{(rows) => <>
        <div className="mb-4 grid gap-3 sm:grid-cols-2"><Stat label="Students with overdue fees" value={new Set(rows.map((r) => r.student_id)).size} /><Stat label="Total pending" value={inr(rows.reduce((n, r) => n + Number(r.pending_amount), 0))} tone="text-red-700" /></div>
        <Card><DataTable rows={rows} rowKey={(r) => r.student_id + r.session_name} exportName="fee-defaulters" empty="No overdue fees" columns={[
          { header: 'Student', value: (r) => r.full_name }, { header: 'Admission No', value: (r) => r.admission_no }, { header: 'Class', value: (r) => `${r.class_name} ${r.section_name}` },
          { header: 'Session', value: (r) => r.session_name }, { header: 'Contact', value: (r) => r.guardian_contact },
          { header: 'Pending months', value: (r) => r.pending_months.map(fmtMonth).join(', ') },
          { header: 'Pending', right: true, value: (r) => Number(r.pending_amount), cell: (r) => inr(r.pending_amount) },
          { header: 'Last payment', value: (r) => r.last_payment, cell: (r) => fmtDate(r.last_payment) },
          { header: 'Status', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> },
        ]} /></Card>
      </>}</Query>
    </>
  );
}
