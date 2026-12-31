import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { defaulters, listTransactions } from '../../services/fees';
import { listPayments, listRecords } from '../../services/salary';
import { studentAttendance, summarise, teacherAttendance } from '../../services/attendance';
import { currentEnrollment, listStudents } from '../../services/students';
import { listTeachers } from '../../services/staff';
import { useClasses, useSessions } from '../../hooks/useLookups';
import { useAuth } from '../../contexts/AuthContext';
import { Card, Filters, FilterInput, FilterSelect, PageHeader, Query } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { MoneyChart } from '../../components/charts';
import { fmtDate, fmtMonth, inr, today } from '../../utils/format';

type Row = Record<string, string | number | null | undefined>;
interface F { from: string; to: string; cls: string; session: string }
const sum = <T,>(list: T[], f: (x: T) => number) => Math.round(list.reduce((n, x) => n + f(x), 0) * 100) / 100;
function group<T>(list: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  list.forEach((x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]));
  return [...m];
}
const txns = (f: F) => listTransactions({ from: f.from, to: f.to, classId: f.cls || undefined, sessionId: f.session || undefined });

/** Each report returns plain rows built from database records; table, CSV and PDF share them. */
const REPORTS: Record<string, { admin?: boolean; dates?: boolean; load: (f: F) => Promise<{ rows: Row[]; chart?: { month: string; amount: number }[] }> }> = {
  'Total students': { admin: true, load: async (f) => ({ rows: (await listStudents()).flatMap((s) => {
    const e = currentEnrollment(s, f.session || undefined);
    if (s.archived_at || (f.session && !e) || (f.cls && e?.class_id !== f.cls)) return [];
    return [{ 'Admission No': s.admission_no, Name: s.full_name, Class: e ? `${e.classes?.name} ${e.sections?.name}` : '', Session: e?.academic_sessions?.name, Gender: s.gender, Contact: s.guardian_contact, Status: s.status }];
  }) }) },
  'Class-wise students': { admin: true, load: async (f) => {
    const list = (await listStudents()).flatMap((s) => (s.student_enrollments ?? []).filter((e) => e.status !== 'moved' && e.is_official && (!f.session || e.session_id === f.session) && (!f.cls || e.class_id === f.cls)).map((e) => ({ s, e })));
    return { rows: group(list, (x) => `${x.e.academic_sessions?.name}|${x.e.classes?.name}|${x.e.sections?.name}`).map(([k, v]) => { const [session, cls, sec] = k.split('|'); return { Session: session, Class: cls, Section: sec, Students: v.length, Boys: v.filter((x) => x.s.gender === 'male').length, Girls: v.filter((x) => x.s.gender === 'female').length }; }) };
  } },
  'Teachers': { admin: true, load: async () => ({ rows: (await listTeachers()).map((t) => ({ ID: t.teacher_code, Name: t.profiles.full_name, Email: t.profiles.email, Phone: t.profiles.phone, Qualification: t.qualification, Joined: fmtDate(t.joining_date), Status: t.profiles.is_active ? 'Active' : 'Inactive' })) }) },
  'Attendance': { admin: true, dates: true, load: async (f) => {
    const [s, t, students, teachers] = await Promise.all([studentAttendance({ from: f.from, to: f.to, classId: f.cls || undefined }), f.cls ? [] : teacherAttendance({ from: f.from, to: f.to }), listStudents(), listTeachers()]);
    const sn = new Map(students.map((x) => [x.id, x.full_name])), tn = new Map(teachers.map((x) => [x.id, x.profiles.full_name]));
    return { rows: [...group(s, (m) => m.student_id!).map(([id, m]) => ({ Type: 'Student', Name: sn.get(id), ...summaryRow(m) })), ...group(t, (m) => m.teacher_id!).map(([id, m]) => ({ Type: 'Teacher', Name: tn.get(id), ...summaryRow(m) }))] };
  } },
  'Daily fee collection': { dates: true, load: async (f) => ({ rows: group(await txns(f), (t) => `${t.paid_on}|${t.method_name}`).sort().reverse().map(([k, v]) => { const [d, m] = k.split('|'); return { Date: fmtDate(d), Method: m, Transactions: v.length, 'Net amount': sum(v, (t) => Number(t.total_amount)) }; }) }) },
  'Monthly fee collection': { dates: true, load: async (f) => {
    const g = group(await txns(f), (t) => t.paid_on.slice(0, 7) + '-01').sort();
    return { rows: g.map(([m, v]) => ({ Month: fmtMonth(m), Transactions: v.length, Discount: sum(v, (t) => Number(t.discount_amount)), 'Net amount': sum(v, (t) => Number(t.total_amount)) })), chart: g.map(([month, v]) => ({ month, amount: sum(v, (t) => Number(t.total_amount)) })) };
  } },
  'Payment history': { dates: true, load: async (f) => ({ rows: (await txns(f)).map((t) => ({ Date: fmtDate(t.paid_on), Receipt: t.receipt_no, Student: t.student_name, Class: `${t.class_name} ${t.section_name}`, Session: t.session_name, Type: t.type, Method: t.method_name, Amount: Number(t.total_amount), By: t.collected_by_name })) }) },
  'Pending fees / defaulters': { load: async (f) => ({ rows: (await defaulters({ session: f.session, cls: f.cls })).map((d) => ({ Student: d.full_name, 'Admission No': d.admission_no, Class: `${d.class_name} ${d.section_name}`, Session: d.session_name, Months: d.pending_months.map(fmtMonth).join(', '), Pending: Number(d.pending_amount), 'Last payment': fmtDate(d.last_payment) })) }) },
  'Salary payments': { dates: true, load: async (f) => ({ rows: (await listPayments({ from: f.from, to: f.to })).map((p) => ({ Date: fmtDate(p.payment_date), 'Payment No': p.payment_no, Teacher: p.salary_records?.teacher_name, 'Salary month': p.salary_records && fmtMonth(p.salary_records.salary_month), Amount: Number(p.amount), Method: p.method_name, Reference: p.reference_no })) }) },
  'Salary expenditure': { admin: true, dates: true, load: async (f) => {
    const [pay, rec] = await Promise.all([listPayments({ from: f.from, to: f.to }), listRecords()]);
    const g = group(pay, (p) => p.payment_date.slice(0, 7) + '-01').sort();
    return { rows: g.map(([m, v]) => ({ 'Paid in': fmtMonth(m), Payments: v.length, Paid: sum(v, (p) => Number(p.amount)), 'Outstanding for that salary month': sum(rec.filter((r) => r.salary_month === m), (r) => Number(r.net_payable) - Number(r.amount_paid)) })), chart: g.map(([month, v]) => ({ month, amount: sum(v, (p) => Number(p.amount)) })) };
  } },
  'Monthly financial': { admin: true, dates: true, load: async (f) => {
    const [fees, pay] = await Promise.all([listTransactions({ from: f.from, to: f.to }), listPayments({ from: f.from, to: f.to })]);
    const months = [...new Set([...fees.map((t) => t.paid_on.slice(0, 7)), ...pay.map((p) => p.payment_date.slice(0, 7))])].sort();
    return { rows: months.map((m) => { const i = sum(fees.filter((t) => t.paid_on.startsWith(m)), (t) => Number(t.total_amount)), o = sum(pay.filter((p) => p.payment_date.startsWith(m)), (p) => Number(p.amount)); return { Month: fmtMonth(m + '-01'), 'Fee income': i, 'Salary paid': o, 'Net (fees − salary)': Math.round((i - o) * 100) / 100 }; }) };
  } },
  'Academic session': { admin: true, load: async (f) => {
    const [students, fees] = await Promise.all([listStudents(), listTransactions({ sessionId: f.session || undefined })]);
    const enr = students.flatMap((s) => s.student_enrollments ?? []).filter((e) => e.is_official && (!f.session || e.session_id === f.session));
    return { rows: group(enr, (e) => e.academic_sessions!.name).map(([name, v]) => ({ Session: name, Students: new Set(v.map((e) => e.student_id)).size, Promoted: v.filter((e) => e.status === 'promoted').length, Detained: v.filter((e) => e.status === 'detained').length, 'Passed out': v.filter((e) => e.status === 'passed_out').length, Transferred: v.filter((e) => e.status === 'transferred').length, 'Fees collected': sum(fees.filter((t) => t.session_name === name), (t) => Number(t.total_amount)) })) };
  } },
};
function summaryRow(m: Parameters<typeof summarise>[0]) { const s = summarise(m); return { Present: s.present, Absent: s.absent, 'Half day': s.half_day, Leave: s.leave, 'Attendance %': s.percent }; }

export default function Reports() {
  const { profile, can } = useAuth();
  const isAdmin = profile!.role === 'admin';
  const names = Object.keys(REPORTS).filter((k) => isAdmin || (!REPORTS[k].admin && (k !== 'Salary payments' || can('process_salary'))));
  const { classes } = useClasses(); const { sessions } = useSessions();
  const [name, setName] = useState(names[0]);
  const [f, setF] = useState<F>(() => ({ from: `${Number(today().slice(0, 4)) - (today().slice(5, 7) < '04' ? 1 : 0)}-04-01`, to: today(), cls: '', session: '' }));
  const [month, setMonth] = useState('');
  const q = useQuery({ queryKey: ['report', name, f], queryFn: () => REPORTS[name].load(f) });
  const set = (k: keyof F) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const pickMonth = (m: string) => { setMonth(m); if (m) setF((p) => ({ ...p, from: `${m}-01`, to: new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10) })); };
  const money = /amount|pending|paid|income|net|collected|discount|outstanding/i;

  return (
    <>
      <PageHeader title={isAdmin ? 'Reports & Analytics' : 'Financial Reports'} />
      <Filters>
        <FilterSelect label="Report" value={name} onChange={setName} options={names.map((n) => ({ value: n, label: n }))} />
        {REPORTS[name].dates && <><FilterInput label="Month" type="month" value={month} onChange={pickMonth} /><FilterInput label="From" type="date" value={f.from} onChange={(v) => { setMonth(''); set('from')(v); }} /><FilterInput label="To" type="date" value={f.to} onChange={(v) => { setMonth(''); set('to')(v); }} /></>}
        <FilterSelect label="Class" value={f.cls} onChange={set('cls')} all="All classes" options={classes.map((c) => ({ value: c.id, label: c.name }))} />
        <FilterSelect label="Academic session" value={f.session} onChange={set('session')} all="All sessions" options={sessions.map((s) => ({ value: s.id, label: s.name }))} />
      </Filters>
      <p className="mb-3 text-xs text-slate-500">Filters that do not apply to a report (for example class on teacher or salary reports) are ignored.</p>
      <Query q={q}>{({ rows, chart }) => <div className="space-y-4">
        {chart && chart.length > 0 && <Card title="Trend"><MoneyChart data={chart} /></Card>}
        <Card title={name}><DataTable key={name} rows={rows.map((r, i) => ({ ...r, _k: i }))} rowKey={(r) => r._k} exportName={name.toLowerCase().replace(/[^a-z]+/g, '-')} empty="No data for these filters" pageSize={25}
          columns={Object.keys(rows[0] ?? {}).map((h) => ({ header: h, value: (r: Row) => r[h], right: typeof rows[0]?.[h] === 'number', cell: typeof rows[0]?.[h] === 'number' && money.test(h) ? (r: Row) => inr(r[h] as number) : undefined }))} /></Card>
      </div>}</Query>
    </>
  );
}
