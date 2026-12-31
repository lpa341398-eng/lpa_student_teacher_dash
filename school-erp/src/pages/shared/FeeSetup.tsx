import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { applyStructure, listDiscounts, listMethods, listStructures, type Component, type Structure } from '../../services/fees';
import { deleteRow, saveRow } from '../../services/academics';
import { useClasses, useSessions } from '../../hooks/useLookups';
import { useAction } from '../../hooks/useAction';
import { Button, Card, Empty, Filters, FilterSelect, Query, useConfirm } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { inr, titleCase } from '../../utils/format';
import type { Discount, PaymentMethod, SchoolClass } from '../../types';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((label, i) => ({ value: String(i + 1), label }));
type Dialog = { kind: 'structure'; cls: SchoolClass; row?: Structure } | { kind: 'component'; structure: Structure; row?: Component } | { kind: 'discount'; row?: Discount } | { kind: 'method'; row?: PaymentMethod } | null;

export default function FeeSetup() {
  const { classes } = useClasses(); const { sessions, current } = useSessions();
  const [picked, setPicked] = useState('');
  const sessionId = picked || current?.id || '';
  const q = useQuery({ queryKey: ['structures', sessionId], queryFn: () => listStructures(sessionId), enabled: !!sessionId });
  const discounts = useQuery({ queryKey: ['discounts'], queryFn: listDiscounts });
  const methods = useQuery({ queryKey: ['methods'], queryFn: listMethods });
  const [dialog, setDialog] = useState<Dialog>(null);
  const confirm = useConfirm();
  const run = useAction((f: () => Promise<unknown>) => f(), 'Saved');
  const apply = useAction((v: { id: string; past: boolean }) => applyStructure(v.id, v.past), 'Fees updated for enrolled students');

  const saveComponent = async (s: Structure, v: Record<string, any>, row?: Component) => {
    const type = v.component_type;
    const single = ['tuition', 'admission', 'transport'].includes(type);
    await saveRow('fee_components', {
      structure_id: s.id, name: v.name, component_type: type, frequency: v.frequency, amount: Number(v.amount),
      due_month: v.frequency === 'monthly' || !v.due_month ? null : Number(v.due_month),
      charge_key: row?.charge_key ?? (single ? type : `${type}:${v.name.trim().toLowerCase()}`),
    }, row?.id);
    await applyStructure(s.id, false);
  };

  return (
    <div className="space-y-4">
      <Filters><FilterSelect label="Academic session" value={sessionId} onChange={setPicked} options={sessions.map((s) => ({ value: s.id, label: s.name }))} /></Filters>
      {!sessionId ? <Card><Empty title="Create an academic session first" /></Card> : <Query q={q}>{(list) => <div className="grid gap-4 lg:grid-cols-2">
        {classes.filter((c) => c.status === 'active').map((c) => {
          const s = list.find((x) => x.class_id === c.id);
          return (
            <Card key={c.id} title={c.name} actions={s ? <>
              <Button small variant="secondary" onClick={() => setDialog({ kind: 'component', structure: s })}>Add charge</Button>
              <Button small variant="ghost" icon={Pencil} aria-label="Edit rules" onClick={() => setDialog({ kind: 'structure', cls: c, row: s })} /></> : <Button small onClick={() => setDialog({ kind: 'structure', cls: c })}>Create structure</Button>}>
              {!s ? <p className="p-4 text-slate-500">No fee structure for this session.</p> : <>
                <ul className="divide-y">{s.fee_components.map((x) => <li key={x.id} className="flex items-center gap-2 px-4 py-2">
                  <span className="flex-1">{x.name}<span className="ml-2 text-xs text-slate-400">{titleCase(x.component_type)} · {titleCase(x.frequency)}{x.due_month ? ` in ${MONTHS[x.due_month - 1].label}` : ''}</span></span>
                  <span className="tabular-nums">{inr(x.amount)}</span>
                  <Button small variant="ghost" icon={Pencil} aria-label="Edit charge" onClick={() => setDialog({ kind: 'component', structure: s, row: x })} />
                  <Button small variant="ghost" icon={Trash2} aria-label="Delete charge" onClick={async () => { if (await confirm({ title: 'Delete charge', message: 'Unpaid charges from this month onward are recalculated. Paid records stay.', danger: true })) run.mutate(async () => { await deleteRow('fee_components', x.id); await applyStructure(s.id, false); }); }} />
                </li>)}{!s.fee_components.length && <li className="px-4 py-3 text-slate-500">Add the monthly tuition fee to begin.</li>}</ul>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-slate-500"><span>Due on day {s.due_day} · Late charge {inr(s.late_fee)}</span>
                  <Button small variant="secondary" onClick={async () => { if (await confirm({ title: 'Recalculate past months', message: 'Apply current amounts to ALL unpaid months in this session, including past ones?', danger: true })) apply.mutate({ id: s.id, past: true }); }}>Re-apply to all unpaid</Button></div>
              </>}
            </Card>);
        })}
        {!classes.length && <Card><Empty title="Create classes first" /></Card>}
      </div>}</Query>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Discounts" actions={<Button small icon={Plus} onClick={() => setDialog({ kind: 'discount' })}>Add</Button>}>
          <Query q={discounts}>{(rows) => <DataTable rows={rows} rowKey={(d) => d.id} search={false} empty="No discounts defined" columns={[
            { header: 'Name', value: (d) => d.name }, { header: 'Value', value: (d) => (d.kind === 'percent' ? `${d.value}%` : inr(d.value)) }, { header: 'On', value: (d) => d.applies_to }, { header: 'Active', value: (d) => (d.is_active ? 'Yes' : 'No') }]}
            actions={(d) => <Button small variant="ghost" icon={Pencil} aria-label="Edit discount" onClick={() => setDialog({ kind: 'discount', row: d })} />} />}</Query>
        </Card>
        <Card title="Payment methods" actions={<Button small icon={Plus} onClick={() => setDialog({ kind: 'method' })}>Add</Button>}>
          <Query q={methods}>{(rows) => <DataTable rows={rows} rowKey={(m) => m.id} search={false} columns={[
            { header: 'Method', value: (m) => m.name }, { header: 'Reference needed', value: (m) => (m.requires_reference ? 'Yes' : 'No') }, { header: 'Active', value: (m) => (m.is_active ? 'Yes' : 'No') }]}
            actions={(m) => <Button small variant="ghost" icon={Pencil} aria-label="Edit method" onClick={() => setDialog({ kind: 'method', row: m })} />} />}</Query>
        </Card>
      </div>

      {dialog?.kind === 'structure' && <FormModal title={`Fee rules: ${dialog.cls.name}`} onClose={() => setDialog(null)} initial={(dialog.row ?? { due_day: 10, late_fee: 0 }) as unknown as Record<string, unknown>}
        fields={[{ name: 'due_day', label: 'Due day of each month', type: 'number', min: 1, max: 28, required: true }, { name: 'late_fee', label: 'Late payment charge (₹)', type: 'number', required: true }]}
        onSubmit={(v) => run.mutateAsync(() => saveRow('fee_structures', { session_id: sessionId, class_id: dialog.cls.id, due_day: Number(v.due_day), late_fee: Number(v.late_fee) }, dialog.row?.id))} />}
      {dialog?.kind === 'component' && <FormModal title={dialog.row ? 'Edit charge' : 'Add charge'} onClose={() => setDialog(null)} initial={(dialog.row ?? { component_type: 'tuition', frequency: 'monthly', name: 'Tuition Fee' }) as unknown as Record<string, unknown>}
        note="Saving recalculates unpaid fees from the current month for enrolled students."
        fields={[{ name: 'name', label: 'Name', required: true },
          { name: 'component_type', label: 'Type', type: 'select', required: true, options: ['tuition', 'admission', 'annual', 'examination', 'transport', 'other'].map((v) => ({ value: v, label: titleCase(v) })) },
          { name: 'frequency', label: 'Charged', type: 'select', required: true, options: [{ value: 'monthly', label: 'Every month' }, { value: 'annual', label: 'Once a year' }, { value: 'one_time', label: 'One time' }] },
          { name: 'due_month', label: 'Month (yearly / one-time)', type: 'select', options: MONTHS }, { name: 'amount', label: 'Amount (₹)', type: 'number', required: true }]}
        onSubmit={(v) => run.mutateAsync(() => saveComponent(dialog.structure, v, dialog.row))} />}
      {dialog?.kind === 'discount' && <FormModal title="Discount" onClose={() => setDialog(null)} initial={(dialog.row ?? { kind: 'percent', applies_to: 'tuition', is_active: true }) as unknown as Record<string, unknown>}
        note="Assign to a student from their class details."
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'kind', label: 'Type', type: 'select', required: true, options: [{ value: 'percent', label: 'Percentage' }, { value: 'fixed', label: 'Fixed amount' }] },
          { name: 'value', label: 'Value', type: 'number', required: true }, { name: 'applies_to', label: 'Applies to', type: 'select', required: true, options: [{ value: 'tuition', label: 'Tuition only' }, { value: 'all', label: 'All charges' }] }, { name: 'is_active', label: 'Active', type: 'checkbox' }]}
        onSubmit={(v) => run.mutateAsync(() => saveRow('fee_discounts', { ...v, value: Number(v.value) }, dialog.row?.id))} />}
      {dialog?.kind === 'method' && <FormModal title="Payment method" onClose={() => setDialog(null)} initial={(dialog.row ?? { is_active: true }) as unknown as Record<string, unknown>}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'requires_reference', label: 'Reference number required', type: 'checkbox' }, { name: 'is_active', label: 'Active', type: 'checkbox' }]}
        onSubmit={(v) => run.mutateAsync(() => saveRow('payment_methods', v, dialog.row?.id))} />}
    </div>
  );
}
