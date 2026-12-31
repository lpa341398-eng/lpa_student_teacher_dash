import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Download, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { collectFee, ledger, listMethods, searchStudents } from '../../services/fees';
import { schoolInfo } from '../../services/portal';
import { logReceipt } from '../../services/fees';
import { useClasses } from '../../hooks/useLookups';
import { useAuth } from '../../contexts/AuthContext';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Empty, Filters, FilterSelect, PageHeader, Query, useConfirm } from '../../components/ui';
import { outputReceipt } from './Receipts';
import { fmtMonth, inr } from '../../utils/format';
import type { FeeStudent, LedgerRow } from '../../types';

const round = (n: number) => Math.round(n * 100) / 100;

function Payment({ student, back }: { student: FeeStudent; back: () => void }) {
  const { can } = useAuth();
  const dues = useQuery({ queryKey: ['ledger', student.id], queryFn: () => ledger(student.id) });
  const methods = (useQuery({ queryKey: ['methods'], queryFn: listMethods }).data ?? []).filter((m) => m.is_active);
  const school = useQuery({ queryKey: ['school'], queryFn: schoolInfo }).data as { allow_partial_payment?: boolean } | undefined;
  const [picked, setPicked] = useState<Record<string, { amount: string; discount: string }>>({});
  const [extras, setExtras] = useState<{ name: string; amount: string }[]>([]);
  const [method, setMethod] = useState(''); const [reference, setReference] = useState(''); const [remarks, setRemarks] = useState('');
  const [session, setSession] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID()); // same key on retry = never charged twice
  const [done, setDone] = useState<string | null>(null);
  const confirm = useConfirm();

  const sessions = [...new Map((dues.data ?? []).map((d) => [d.session_id, d.session_name])).entries()];
  const sessionId = session || (dues.data?.find((d) => d.balance > 0)?.session_id ?? sessions[sessions.length - 1]?.[0] ?? '');
  const rows = (dues.data ?? []).filter((d) => d.session_id === sessionId);
  const months = [...new Set(rows.map((r) => r.period_month))];

  const selected = rows.filter((r) => picked[r.due_id]);
  const gross = selected.reduce((n, r) => n + (Number(picked[r.due_id].amount) || 0), 0) + extras.reduce((n, x) => n + (Number(x.amount) || 0), 0);
  const discount = selected.reduce((n, r) => n + (Number(picked[r.due_id].discount) || 0), 0);
  const invalid = selected.some((r) => { const p = picked[r.due_id], a = Number(p.amount), d = Number(p.discount || 0); return a < 0 || d < 0 || a + d <= 0 || round(a + d) > Number(r.balance); })
    || extras.some((x) => !x.name.trim() || !(Number(x.amount) > 0));
  const chosenMethod = methods.find((m) => m.id === method);
  const ready = gross > 0 && !invalid && chosenMethod && (!chosenMethod.requires_reference || reference.trim());

  const full = (r: LedgerRow) => ({ amount: String(r.balance), discount: '' });
  const toggle = (list: LedgerRow[], on: boolean) => setPicked((p) => {
    const next = { ...p };
    list.filter((r) => r.balance > 0).forEach((r) => { if (on) next[r.due_id] = next[r.due_id] ?? full(r); else delete next[r.due_id]; });
    return next;
  });
  const pay = useAction(() => collectFee({
    student_id: student.id, session_id: sessionId, method_id: method, reference_no: reference, remarks, idempotency_key: key,
    items: selected.map((r) => ({ due_id: r.due_id, amount: Number(picked[r.due_id].amount), discount: Number(picked[r.due_id].discount || 0) })),
    extras: extras.map((x) => ({ name: x.name.trim(), amount: Number(x.amount) })),
  }), 'Payment recorded', (r) => { setDone(r.transaction_id); void logReceipt(r.transaction_id, 'generate'); void outputReceipt(r.transaction_id, 'download'); });

  if (done) return (
    <Card className="mx-auto max-w-md p-8 text-center">
      <CheckCircle2 className="mx-auto mb-3 text-emerald-600" size={40} /><h2 className="text-lg font-semibold">Payment saved</h2><p className="mb-5 text-slate-500">The receipt PDF for {student.full_name} is ready.</p>
      <div className="flex flex-wrap justify-center gap-2"><Button icon={Download} onClick={() => outputReceipt(done, 'download')}>Download</Button><Button variant="secondary" icon={Printer} onClick={() => outputReceipt(done, 'print')}>Print</Button>
        <Button variant="secondary" onClick={() => { setDone(null); setPicked({}); setExtras([]); setReference(''); setRemarks(''); setKey(crypto.randomUUID()); }}>Collect more</Button><Button variant="ghost" onClick={back}>Another student</Button></div>
    </Card>
  );
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3"><Button variant="secondary" icon={ArrowLeft} onClick={back}>Back</Button>
        <div><p className="font-semibold">{student.full_name}</p><p className="text-xs text-slate-500">{student.admission_no} · {student.class_name} {student.section_name} · Father: {student.father_name ?? '—'}</p></div>
        {sessions.length > 1 && <div className="ml-auto"><FilterSelect label="Session" value={sessionId} onChange={(v) => { setSession(v); setPicked({}); }} options={sessions.map(([value, label]) => ({ value, label }))} /></div>}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <Card title="Paid and unpaid months">
          <Query q={dues}>{() => !months.length ? <Empty title="No fees charged yet" hint="Check that a fee structure exists for this class and session." /> : <div className="divide-y">{months.map((m) => {
            const list = rows.filter((r) => r.period_month === m);
            const open = list.filter((r) => r.balance > 0);
            return (
              <div key={m} className="px-4 py-3">
                <label className="flex items-center gap-2 font-semibold"><input type="checkbox" disabled={!open.length} checked={open.length > 0 && open.every((r) => picked[r.due_id])} onChange={(e) => toggle(list, e.target.checked)} />{fmtMonth(m)}
                  <span className="ml-auto font-normal">{open.length ? <span className="tabular-nums">Balance {inr(open.reduce((n, r) => n + Number(r.balance), 0))}</span> : <Badge value="paid" />}</span></label>
                {list.map((r) => (
                  <div key={r.due_id} className="mt-1.5 flex flex-wrap items-center gap-2 pl-6 text-slate-600">
                    <input type="checkbox" aria-label={`${r.description} ${fmtMonth(m)}`} disabled={r.balance <= 0} checked={!!picked[r.due_id]} onChange={(e) => toggle([r], e.target.checked)} />
                    <span className="min-w-40 flex-1">{r.description} <span className="text-xs text-slate-400">{inr(r.amount)}{Number(r.discount) > 0 && ` · discount ${inr(r.discount)}`}</span></span>
                    <Badge value={r.status} />
                    {picked[r.due_id] ? <>
                      <label className="text-xs">Pay <input className="input ml-1 inline w-24" type="number" min={0} disabled={school?.allow_partial_payment === false} value={picked[r.due_id].amount} onChange={(e) => setPicked({ ...picked, [r.due_id]: { ...picked[r.due_id], amount: e.target.value } })} /></label>
                      {can('apply_discount') && <label className="text-xs">Discount <input className="input ml-1 inline w-20" type="number" min={0} value={picked[r.due_id].discount}
                        onChange={(e) => setPicked({ ...picked, [r.due_id]: { discount: e.target.value, amount: String(Math.max(0, round(Number(r.balance) - (Number(e.target.value) || 0)))) } })} /></label>}
                    </> : <span className="w-24 text-right tabular-nums">{inr(r.balance)}</span>}
                  </div>))}
              </div>);
          })}</div>}</Query>
        </Card>
        <Card title="Payment" className="h-fit xl:sticky xl:top-20">
          <div className="space-y-3 p-4">
            {can('add_charges') && <div>
              {extras.map((x, i) => <div key={i} className="mb-2 flex gap-1"><input className="input" placeholder="Charge name" aria-label="Charge name" value={x.name} onChange={(e) => setExtras(extras.map((y, j) => j === i ? { ...y, name: e.target.value } : y))} />
                <input className="input w-24" type="number" min={1} placeholder="₹" aria-label="Charge amount" value={x.amount} onChange={(e) => setExtras(extras.map((y, j) => j === i ? { ...y, amount: e.target.value } : y))} />
                <Button small variant="ghost" icon={Trash2} aria-label="Remove charge" onClick={() => setExtras(extras.filter((_, j) => j !== i))} /></div>)}
              <Button small variant="secondary" icon={Plus} onClick={() => setExtras([...extras, { name: '', amount: '' }])}>Additional charge</Button>
            </div>}
            <label className="block text-xs font-medium">Payment method<select className="input mt-1" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Select…</option>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            {chosenMethod && chosenMethod.name !== 'Cash' && <label className="block text-xs font-medium">Reference / cheque no.{chosenMethod.requires_reference && ' *'}<input className="input mt-1" value={reference} onChange={(e) => setReference(e.target.value)} /></label>}
            <label className="block text-xs font-medium">Remarks<input className="input mt-1" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></label>
            <dl className="space-y-1 border-t pt-3">
              <div className="flex justify-between"><dt>Items</dt><dd>{selected.length + extras.length}</dd></div>
              <div className="flex justify-between"><dt>Discount</dt><dd>{inr(discount)}</dd></div>
              <div className="flex justify-between text-lg font-semibold"><dt>Total</dt><dd>{inr(gross)}</dd></div>
            </dl>
            {invalid && <p className="text-xs text-red-600">Check the amounts: each line must be positive and within its balance.</p>}
            <Button className="w-full" disabled={!ready} loading={pay.isPending} onClick={async () => { if (await confirm({ title: 'Confirm payment', message: `Collect ${inr(gross)} by ${chosenMethod!.name} from ${student.full_name}?`, confirm: 'Collect payment' })) pay.mutate(); }}>Collect {inr(gross)}</Button>
          </div>
        </Card>
      </div>
    </>
  );
}

export default function CollectFee() {
  const [params] = useSearchParams();
  const { classes } = useClasses();
  const { profile } = useAuth();
  const [text, setText] = useState(params.get('q') ?? '');
  const [term, setTerm] = useState(text);
  const [cls, setCls] = useState('');
  const [student, setStudent] = useState<FeeStudent | null>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(text), 300); return () => clearTimeout(t); }, [text]);
  useEffect(() => { const s = params.get('q'); if (s) { setText(s); setStudent(null); } }, [params]);
  const q = useQuery({ queryKey: ['fee-students', term, cls], queryFn: () => searchStudents(term, cls) });
  return (
    <>
      {profile!.role !== 'admin' && <PageHeader title="Collect Fee" />}
      {student ? <Payment key={student.id} student={student} back={() => setStudent(null)} /> : <>
        <Filters>
          <div className="relative w-full max-w-md"><Search size={15} className="absolute left-2.5 top-2.5 text-slate-400" /><input autoFocus className="input pl-8" placeholder="Name, student ID, admission no. or class" aria-label="Search student" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <FilterSelect label="Class" value={cls} onChange={setCls} all="All classes" options={classes.map((c) => ({ value: c.id, label: c.name }))} />
        </Filters>
        <Card><Query q={q}>{(rows) => rows.length ? <ul className="divide-y">{rows.map((s) => <li key={s.id}><button className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-slate-50" onClick={() => setStudent(s)}>
          <span><span className="font-medium">{s.full_name}</span> <span className="text-xs text-slate-500">{s.student_code} · {s.admission_no}</span></span><span className="text-slate-500">{s.class_name} {s.section_name}</span><Badge value={s.status} /></button></li>)}</ul> : <Empty title="No matching students" />}</Query></Card>
        {(q.data?.length ?? 0) === 50 && <p className="mt-2 text-xs text-slate-500">Showing the first 50. Type more to narrow the list.</p>}
      </>}
    </>
  );
}
