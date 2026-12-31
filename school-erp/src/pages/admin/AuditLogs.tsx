import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye } from 'lucide-react';
import { auditLogs } from '../../services/portal';
import { Button, Card, Filters, FilterInput, Modal, PageHeader, Query } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { fmtDateTime, titleCase, today } from '../../utils/format';
import type { AuditLog } from '../../types';

export default function AuditLogs() {
  const [from, setFrom] = useState(() => today().slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [view, setView] = useState<AuditLog | null>(null);
  const q = useQuery({ queryKey: ['audit', from, to], queryFn: () => auditLogs(from, to), enabled: !!from && !!to });
  return (
    <>
      <PageHeader title="Audit Logs" subtitle="Read-only. Records cannot be changed or deleted." />
      <Filters><FilterInput label="From" type="date" value={from} onChange={setFrom} /><FilterInput label="To" type="date" value={to} onChange={setTo} /></Filters>
      <Card><Query q={q}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} exportName="audit-log" pageSize={25} columns={[
        { header: 'When', value: (r) => r.created_at, cell: (r) => fmtDateTime(r.created_at) }, { header: 'User', value: (r) => r.user_name ?? 'System' }, { header: 'Role', value: (r) => titleCase(r.user_role) },
        { header: 'Action', value: (r) => r.action }, { header: 'Entity', value: (r) => titleCase(r.entity_type) }, { header: 'Entity ID', value: (r) => r.entity_id, cell: (r) => <span className="font-mono text-xs">{r.entity_id?.slice(0, 8)}</span> },
      ]} actions={(r) => <Button small variant="ghost" icon={Eye} aria-label="View details" onClick={() => setView(r)} />} />}</Query></Card>
      {view && <Modal wide title={view.action} onClose={() => setView(null)}>
        <p className="mb-2 text-xs text-slate-500">User ID: {view.user_id ?? '—'} · Entity ID: {view.entity_id ?? '—'}</p>
        <pre className="overflow-x-auto rounded bg-slate-50 p-3 text-xs">{JSON.stringify(view.details, null, 2)}</pre></Modal>}
    </>
  );
}
