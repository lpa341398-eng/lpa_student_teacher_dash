import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { deleteRow, promoteStudents, saveRow, setCurrentSession } from '../../services/academics';
import { currentEnrollment, listStudents } from '../../services/students';
import { useClasses, useSessions } from '../../hooks/useLookups';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Empty, Filters, FilterSelect, PageHeader, Query, useConfirm } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { fmtDate } from '../../utils/format';
import type { Session } from '../../types';

export default function Sessions() {
  const q = useSessions();
  const { classes } = useClasses();
  const students = useQuery({ queryKey: ['students'], queryFn: listStudents }).data ?? [];
  const [dialog, setDialog] = useState<{ row?: Session } | null>(null);
  const [from, setFrom] = useState(''); const [fromSection, setFromSection] = useState('');
  const [to, setTo] = useState(''); const [toClass, setToClass] = useState(''); const [toSection, setToSection] = useState('');
  const [skip, setSkip] = useState<string[]>([]);
  const [action, setAction] = useState('promote');
  const confirm = useConfirm();
  const save = useAction((v: { data: Record<string, unknown>; id?: string }) => saveRow('academic_sessions', v.data, v.id), 'Session saved');
  const remove = useAction((id: string) => deleteRow('academic_sessions', id), 'Session deleted');
  const makeCurrent = useAction(setCurrentSession, 'Current session changed');
  const promote = useAction(promoteStudents, 'Students updated', () => setSkip([]));

  const eligible = students.flatMap((s) => { const e = from ? currentEnrollment(s, from) : undefined; return e && e.status === 'active' && e.is_official && e.section_id === fromSection ? [{ s, e }] : []; });
  const chosen = eligible.filter((x) => !skip.includes(x.s.id));
  const ready = chosen.length > 0 && (action === 'pass_out' || (to && toClass && toSection && to !== from));
  const sectionOptions = classes.flatMap((c) => c.sections.map((s) => ({ value: s.id, label: `${c.name} - ${s.name}` })));

  return (
    <>
      <PageHeader title="Academic Sessions" actions={<Button icon={Plus} onClick={() => setDialog({})}>New session</Button>} />
      <div className="space-y-5">
        <Card><Query q={q}>{(rows) => <DataTable rows={rows} rowKey={(s) => s.id} search={false} empty="No sessions yet. Create one such as 2026-2027." columns={[
          { header: 'Session', value: (s) => s.name }, { header: 'Start', value: (s) => s.start_date, cell: (s) => fmtDate(s.start_date) }, { header: 'End', value: (s) => s.end_date, cell: (s) => fmtDate(s.end_date) },
          { header: 'State', value: (s) => (s.is_current ? 'Current' : ''), cell: (s) => (s.is_current ? <Badge value="active" label="Current" /> : '—') }]}
          actions={(s) => <>
            {!s.is_current && <Button small variant="secondary" onClick={async () => { if (await confirm({ title: 'Change current session', message: `Make ${s.name} current? Dashboards and teacher access follow the current session.` })) makeCurrent.mutate(s.id); }}>Make current</Button>}
            <Button small variant="ghost" icon={Pencil} aria-label="Edit session" onClick={() => setDialog({ row: s })} />
            <Button small variant="ghost" icon={Trash2} aria-label="Delete session" onClick={async () => { if (await confirm({ title: 'Delete session', message: 'Only a session with no records can be deleted.', danger: true })) remove.mutate(s.id); }} />
          </>} />}</Query></Card>

        <Card title="Promote or pass out students">
          <div className="p-4">
            <Filters>
              <FilterSelect label="From session" value={from} onChange={setFrom} all="Select…" options={q.sessions.map((s) => ({ value: s.id, label: s.name }))} />
              <FilterSelect label="From class-section" value={fromSection} onChange={(v) => { setFromSection(v); setSkip([]); }} all="Select…" options={sectionOptions} />
              <FilterSelect label="Action" value={action} onChange={setAction} options={[{ value: 'promote', label: 'Promote' }, { value: 'detain', label: 'Repeat year' }, { value: 'pass_out', label: 'Pass out' }]} />
              {action !== 'pass_out' && <>
                <FilterSelect label="To session" value={to} onChange={setTo} all="Select…" options={q.sessions.filter((s) => s.id !== from).map((s) => ({ value: s.id, label: s.name }))} />
                <FilterSelect label="To class" value={toClass} onChange={(v) => { setToClass(v); setToSection(''); }} all="Select…" options={classes.filter((c) => c.status === 'active').map((c) => ({ value: c.id, label: c.name }))} />
                <FilterSelect label="To section" value={toSection} onChange={setToSection} all="Select…" options={classes.find((c) => c.id === toClass)?.sections.map((s) => ({ value: s.id, label: s.name })) ?? []} />
              </>}
            </Filters>
            {!eligible.length ? <Empty title="Select a session and class-section with active students" /> : <>
              <p className="mb-2 text-slate-500">Untick students who should not be included. Previous records and unpaid fees are kept.</p>
              <ul className="mb-4 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{eligible.map(({ s, e }) => <li key={s.id}><label className="flex gap-2"><input type="checkbox" checked={!skip.includes(s.id)} onChange={(ev) => setSkip(ev.target.checked ? skip.filter((x) => x !== s.id) : [...skip, s.id])} />{e.roll_no ? `${e.roll_no}. ` : ''}{s.full_name}</label></li>)}</ul>
              <Button disabled={!ready} loading={promote.isPending} onClick={async () => { if (await confirm({ title: 'Confirm', message: `Apply "${action.replace('_', ' ')}" to ${chosen.length} student(s)?` })) promote.mutate({ from, students: chosen.map((x) => x.s.id), action, to, cls: toClass, section: toSection }); }}>Apply to {chosen.length} student(s)</Button>
            </>}
          </div>
        </Card>
      </div>
      {dialog && <FormModal title={dialog.row ? 'Edit session' : 'New session'} onClose={() => setDialog(null)} initial={(dialog.row ?? {}) as unknown as Record<string, unknown>}
        fields={[{ name: 'name', label: 'Name (e.g. 2027-2028)', required: true }, { name: 'start_date', label: 'Start date', type: 'date', required: true }, { name: 'end_date', label: 'End date', type: 'date', required: true }]}
        onSubmit={(v) => save.mutateAsync({ data: v, id: dialog.row?.id })} />}
    </>
  );
}
