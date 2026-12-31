import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Wallet } from 'lucide-react';
import { addAdjustment, adjustments, generateSalaries, listPayments, listRecords, paySalary } from '../../services/salary';
import { listMethods } from '../../services/fees';
import { useAuth } from '../../contexts/AuthContext';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Filters, FilterInput, FilterSelect, Modal, PageHeader, Query, Stat, Tabs, useConfirm } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { fmtDate, fmtMonth, inr, thisMonth, today } from '../../utils/format';
import type { SalaryRecord } from '../../types';

export default function Salary() {
  const { profile } = useAuth();
  const isAdmin = profile!.role === 'admin';
  const [tab, setTab] = useState('Monthly salaries');
  const [month, setMonth] = useState(thisMonth);
  const [status, setStatus] = useState('');
  const records = useQuery({ queryKey: ['salary-records', 'month', month], queryFn: () => listRecords({ month: month || undefined }) });
  const payments = useQuery({ queryKey: ['salary-payments'], queryFn: () => listPayments() });
  const methods = (useQuery({ queryKey: ['methods'], queryFn: listMethods }).data ?? []).filter((m) => m.is_active);
  const [dialog, setDialog] = useState<{ kind: 'pay' | 'adjust' | 'view'; r: SalaryRecord; key: string } | null>(null);
  const adj = useQuery({ queryKey: ['adjustments', dialog?.r.id], queryFn: () => adjustments(dialog!.r.id), enabled: dialog?.kind === 'view' });
  const confirm = useConfirm();
  const generate = useAction(generateSalaries, undefined, (n) => import('sonner').then((m) => m.toast.success(n ? `${n} salary record(s) created` : 'No new records. Check that teachers have a salary set.')));
  const pay = useAction(paySalary, 'Salary payment recorded');
  const adjust = useAction((v: Record<string, any>) => addAdjustment(dialog!.r.id, v.kind, Number(v.amount), v.reason), 'Adjustment saved');
  const rows = (records.data ?? []).filter((r) => !status || (status === 'unpaid' ? r.status !== 'paid' : r.status === status));

  return (
    <>
      <PageHeader title={isAdmin ? 'Salary Management' : 'Salary Payments'} subtitle={isAdmin ? 'Set salaries from each teacher’s profile (Teachers → Salary).' : undefined} />
      <Tabs tabs={['Monthly salaries', 'Payment history']} value={tab} onChange={setTab} />
      {tab === 'Monthly salaries' ? <>
        <Filters>
          <FilterInput label="Salary month" type="month" value={month} onChange={setMonth} />
          <FilterSelect label="Status" value={status} onChange={setStatus} all="All" options={[{ value: 'unpaid', label: 'Unpaid (pending or partial)' }, { value: 'pending', label: 'Pending' }, { value: 'partially_paid', label: 'Partially paid' }, { value: 'paid', label: 'Paid' }]} />
          <Button icon={Plus} disabled={!month} loading={generate.isPending} onClick={async () => { if (await confirm({ title: 'Generate salary records', message: `Create salary records for ${fmtMonth(month + '-01')}? Existing records are not changed.` })) generate.mutate(month); }}>Generate for month</Button>
        </Filters>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Stat label="Net payable" value={inr(rows.reduce((n, r) => n + Number(r.net_payable), 0))} /><Stat label="Paid" value={inr(rows.reduce((n, r) => n + Number(r.amount_paid), 0))} />
          <Stat label="Outstanding" value={inr(rows.reduce((n, r) => n + Number(r.net_payable) - Number(r.amount_paid), 0))} />
        </div>
        <Card><Query q={records}>{() => <DataTable rows={rows} rowKey={(r) => r.id} exportName="salary-records" empty="No salary records. Generate them for this month." columns={[
          { header: 'Teacher ID', value: (r) => r.teacher_code }, { header: 'Teacher', value: (r) => r.teacher_name }, { header: 'Month', value: (r) => r.salary_month, cell: (r) => fmtMonth(r.salary_month) },
          { header: 'Base', right: true, value: (r) => Number(r.base_salary) }, { header: 'Bonus', right: true, value: (r) => Number(r.bonus) }, { header: 'Deduction', right: true, value: (r) => Number(r.deduction) },
          { header: 'Net', right: true, value: (r) => Number(r.net_payable), cell: (r) => inr(r.net_payable) }, { header: 'Paid', right: true, value: (r) => Number(r.amount_paid), cell: (r) => inr(r.amount_paid) },
          { header: 'Status', value: (r) => r.status, cell: (r) => <Badge value={r.status} /> },
        ]} actions={(r) => <>
          <Button small variant="ghost" onClick={() => setDialog({ kind: 'view', r, key: '' })}>Details</Button>
          {isAdmin && <Button small variant="secondary" onClick={() => setDialog({ kind: 'adjust', r, key: '' })}>Adjust</Button>}
          <Button small icon={Wallet} disabled={Number(r.net_payable) - Number(r.amount_paid) <= 0} onClick={() => setDialog({ kind: 'pay', r, key: crypto.randomUUID() })}>Pay</Button>
        </>} />}</Query></Card>
      </> : <Card><Query q={payments}>{(list) => <DataTable rows={list} rowKey={(p) => p.id} exportName="salary-payments" columns={[
        { header: 'Payment No', value: (p) => p.payment_no }, { header: 'Date', value: (p) => p.payment_date, cell: (p) => fmtDate(p.payment_date) }, { header: 'Teacher', value: (p) => p.salary_records?.teacher_name },
        { header: 'Salary month', value: (p) => p.salary_records && fmtMonth(p.salary_records.salary_month) }, { header: 'Amount', right: true, value: (p) => Number(p.amount), cell: (p) => inr(p.amount) },
        { header: 'Method', value: (p) => p.method_name }, { header: 'Reference', value: (p) => p.reference_no }, { header: 'Processed by', value: (p) => p.processed_by_name }]} />}</Query></Card>}

      {dialog?.kind === 'pay' && <FormModal title={`Pay ${dialog.r.teacher_name}: ${fmtMonth(dialog.r.salary_month)}`} submit="Record payment" onClose={() => setDialog(null)}
        initial={{ amount: Number(dialog.r.net_payable) - Number(dialog.r.amount_paid), payment_date: today() }}
        fields={[{ name: 'amount', label: 'Amount (₹)', type: 'number', min: 1, max: Number(dialog.r.net_payable) - Number(dialog.r.amount_paid), required: true }, { name: 'payment_date', label: 'Payment date', type: 'date', required: true },
          { name: 'method_id', label: 'Payment method', type: 'select', required: true, options: methods.map((m) => ({ value: m.id, label: m.name })) }, { name: 'reference_no', label: 'Transaction reference' }]}
        onSubmit={(v) => pay.mutateAsync({ ...v, amount: Number(v.amount), record_id: dialog.r.id, idempotency_key: dialog.key })} />}
      {dialog?.kind === 'adjust' && <FormModal title={`Bonus or deduction: ${dialog.r.teacher_name}`} onClose={() => setDialog(null)} onSubmit={(v) => adjust.mutateAsync(v)} initial={{ kind: 'bonus' }}
        fields={[{ name: 'kind', label: 'Type', type: 'select', required: true, options: [{ value: 'bonus', label: 'Bonus' }, { value: 'deduction', label: 'Deduction' }] }, { name: 'amount', label: 'Amount (₹)', type: 'number', min: 1, required: true }, { name: 'reason', label: 'Reason', required: true }]} />}
      {dialog?.kind === 'view' && <Modal wide title={`${dialog.r.teacher_name}: ${fmtMonth(dialog.r.salary_month)}`} onClose={() => setDialog(null)}>
        <h3 className="mb-1 font-semibold">Adjustments</h3>
        <Query q={adj}>{(list) => list.length ? <ul className="mb-4 divide-y">{list.map((a) => <li key={a.id} className="flex justify-between py-1.5"><span>{a.kind === 'bonus' ? 'Bonus' : 'Deduction'}: {a.reason}</span><span>{inr(a.amount)}</span></li>)}</ul> : <p className="mb-4 text-slate-500">None</p>}</Query>
        <h3 className="mb-1 font-semibold">Payments</h3>
        <ul className="divide-y">{(payments.data ?? []).filter((p) => p.record_id === dialog.r.id).map((p) => <li key={p.id} className="flex justify-between py-1.5"><span>{fmtDate(p.payment_date)} · {p.method_name} · {p.payment_no}</span><span>{inr(p.amount)}</span></li>)}</ul>
      </Modal>}
    </>
  );
}
