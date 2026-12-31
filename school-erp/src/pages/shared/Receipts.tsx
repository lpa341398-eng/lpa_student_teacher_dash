import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Pencil, Printer, RotateCcw, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { correctFee, getTransaction, listMethods, listTransactions, logReceipt, refundFee, voidFee } from '../../services/fees';
import { schoolInfo } from '../../services/portal';
import { logoDataUrl } from '../../services/storage';
import { buildReceipt } from '../../utils/receipt';
import { useAuth } from '../../contexts/AuthContext';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Filters, FilterInput, Modal, PageHeader, Query } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import { fmtDate, fmtMonth, inr, today } from '../../utils/format';
import type { FeeTxn } from '../../types';

/** Always rebuilds the PDF from the committed database record. */
export async function outputReceipt(id: string, mode: 'download' | 'print') {
  const win = mode === 'print' ? window.open('', '_blank') : null; // open before awaiting, so it isn't blocked
  try {
    const [txn, school] = await Promise.all([getTransaction(id), schoolInfo()]);
    const doc = await buildReceipt(txn, school, await logoDataUrl(school.logo_path));
    if (mode === 'download') doc.save(`${txn.receipt_no}.pdf`);
    else {
      doc.autoPrint();
      const url = doc.output('bloburl').toString();
      if (win) win.location.href = url; else toast.error('Allow pop-ups to print, or download the PDF instead');
    }
    await logReceipt(id, mode);
  } catch (e) { win?.close(); toast.error((e as Error).message); }
}

export function ReceiptActions({ txn }: { txn: FeeTxn }) {
  return <>
    <Button small variant="ghost" icon={Download} aria-label={`Download ${txn.receipt_no}`} title="Download PDF" onClick={() => outputReceipt(txn.id, 'download')} />
    <Button small variant="ghost" icon={Printer} aria-label={`Print ${txn.receipt_no}`} title="Print" onClick={() => outputReceipt(txn.id, 'print')} />
  </>;
}

function RefundModal({ txn, all, onClose }: { txn: FeeTxn; all: FeeTxn[]; onClose: () => void }) {
  const refunded = (id: string) => -all.flatMap((t) => t.fee_payment_allocations ?? []).filter((a) => a.source_allocation_id === id).reduce((n, a) => n + Number(a.amount), 0);
  const lines = (txn.fee_payment_allocations ?? []).map((a) => ({ ...a, left: Number(a.amount) - refunded(a.id) })).filter((a) => a.left > 0);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const run = useAction(() => refundFee(txn.id, Object.entries(amounts).filter(([, v]) => Number(v) > 0).map(([allocation_id, v]) => ({ allocation_id, amount: Number(v) })), reason), 'Refund recorded', onClose);
  const total = Object.values(amounts).reduce((n, v) => n + (Number(v) || 0), 0);
  const invalid = lines.some((l) => Number(amounts[l.id] || 0) < 0 || Number(amounts[l.id] || 0) > l.left);
  return (
    <Modal title={`Refund against ${txn.receipt_no}`} onClose={onClose}>
      {lines.map((l) => <label key={l.id} className="mb-2 flex items-center justify-between gap-3">
        <span>{fmtMonth(l.period_month)} · {l.description} <span className="text-xs text-slate-500">(up to {inr(l.left)})</span></span>
        <input className="input w-28" type="number" min={0} max={l.left} value={amounts[l.id] ?? ''} onChange={(e) => setAmounts({ ...amounts, [l.id]: e.target.value })} />
      </label>)}
      <label className="mt-3 block text-xs font-medium">Reason *<input className="input mt-1" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" loading={run.isPending} disabled={!total || invalid || !reason.trim()} onClick={() => run.mutate()}>Refund {inr(total)}</Button></div>
    </Modal>
  );
}

export default function Receipts() {
  const { can, profile } = useAuth();
  const [params] = useSearchParams();
  const [from, setFrom] = useState(''); const [to, setTo] = useState(today);
  const q = useQuery({ queryKey: ['transactions', from, to], queryFn: () => listTransactions({ from: from || undefined }) });
  const methods = useQuery({ queryKey: ['methods'], queryFn: listMethods }).data ?? [];
  const [dialog, setDialog] = useState<{ kind: 'refund' | 'void' | 'correct'; txn: FeeTxn } | null>(null);
  const run = useAction((f: () => Promise<unknown>) => f(), 'Saved');
  const isAdmin = profile!.role === 'admin';
  return (
    <>
      {profile!.role !== 'admin' && <PageHeader title="Receipts & Payment History" />}
      <Filters><FilterInput label="From date" type="date" value={from} onChange={setFrom} /><FilterInput label="To date" type="date" value={to} onChange={setTo} /></Filters>
      <Card><Query q={q}>{(all) => <DataTable rows={all.filter((t) => !to || t.paid_on <= to)} rowKey={(t) => t.id} exportName="payment-history" initialSearch={params.get('q') ?? ''} columns={[
        { header: 'Receipt No', value: (t) => t.receipt_no }, { header: 'Transaction ID', value: (t) => t.txn_no }, { header: 'Date', value: (t) => t.paid_on, cell: (t) => fmtDate(t.paid_on) },
        { header: 'Student', value: (t) => t.student_name }, { header: 'Class', value: (t) => `${t.class_name} ${t.section_name}` }, { header: 'Method', value: (t) => t.method_name },
        { header: 'Amount', right: true, value: (t) => Number(t.total_amount), cell: (t) => inr(t.total_amount) }, { header: 'By', value: (t) => t.collected_by_name },
        { header: 'Status', value: (t) => (t.type === 'payment' ? t.status : t.type), cell: (t) => <Badge value={t.type === 'payment' ? t.status : t.type} /> },
      ]} actions={(t) => <>
        <ReceiptActions txn={t} />
        {t.type === 'payment' && ['completed', 'partially_refunded'].includes(t.status) && can('refund') && <Button small variant="ghost" icon={Undo2} title="Refund" aria-label="Refund" onClick={() => setDialog({ kind: 'refund', txn: t })} />}
        {isAdmin && t.type === 'payment' && <Button small variant="ghost" icon={Pencil} title="Correct method or reference" aria-label="Correct details" onClick={() => setDialog({ kind: 'correct', txn: t })} />}
        {isAdmin && t.type === 'payment' && t.status === 'completed' && <Button small variant="ghost" icon={RotateCcw} title="Void (wrong entry)" aria-label="Void receipt" onClick={() => setDialog({ kind: 'void', txn: t })} />}
      </>} />}</Query></Card>
      {dialog?.kind === 'refund' && <RefundModal txn={dialog.txn} all={q.data ?? []} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'void' && <FormModal title={`Void ${dialog.txn.receipt_no}`} submit="Void receipt" onClose={() => setDialog(null)} note={`This reverses ${inr(dialog.txn.total_amount)} and reopens the fees. Then collect again with the right values.`}
        fields={[{ name: 'reason', label: 'Reason', required: true }]} onSubmit={(v) => run.mutateAsync(() => voidFee(dialog.txn.id, v.reason))} />}
      {dialog?.kind === 'correct' && <FormModal title={`Correct ${dialog.txn.receipt_no}`} onClose={() => setDialog(null)} initial={{ method: dialog.txn.payment_method_id, reference: dialog.txn.reference_no }}
        fields={[{ name: 'method', label: 'Payment method', type: 'select', required: true, options: methods.map((m) => ({ value: m.id, label: m.name })) }, { name: 'reference', label: 'Reference number' }, { name: 'reason', label: 'Reason', required: true }]}
        onSubmit={(v) => run.mutateAsync(() => correctFee(dialog.txn.id, v.method, v.reference, v.reason))} />}
    </>
  );
}
