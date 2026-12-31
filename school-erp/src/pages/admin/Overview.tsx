import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CalendarCheck, IndianRupee, School, UserPlus, UserRound, Users, Wallet } from 'lucide-react';
import { adminDashboard } from '../../services/portal';
import { Badge, Card, Empty, PageHeader, Query, Stat } from '../../components/ui';
import { AttendanceChart, MoneyChart } from '../../components/charts';
import { fmtDate, inr } from '../../utils/format';

const att = (a: { marked: number; present: number; half_day: number }) => (a.marked ? `${Math.round(((a.present + a.half_day / 2) / a.marked) * 100)}%` : 'Not marked');

export default function Overview() {
  const q = useQuery({ queryKey: ['admin-dashboard'], queryFn: adminDashboard });
  const actions: [string, string, typeof Users][] = [['Admit student', '/admin/students?new=1', UserPlus], ['Collect fee', '/admin/fees?tab=Collect', IndianRupee], ['Mark attendance', '/admin/attendance', CalendarCheck], ['Pay salary', '/admin/salary', Wallet]];
  return (
    <>
      <PageHeader title="Overview" subtitle="Live figures from school records" actions={actions.map(([label, to, Icon]) => (
        <Link key={to} to={to} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 font-medium hover:bg-slate-50"><Icon size={15} />{label}</Link>))} />
      <Query q={q}>{(d) => (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Students" value={d.students} hint={`${d.active_students} active`} icon={Users} />
            <Stat label="Teachers" value={d.teachers} hint={`${d.active_teachers} active`} icon={UserRound} />
            <Stat label="Active classes" value={d.classes} icon={School} />
            <Stat label="Student attendance today" value={att(d.student_attendance_today)} hint={`${d.student_attendance_today.marked} marked`} icon={CalendarCheck} />
            <Stat label="Teacher attendance today" value={att(d.teacher_attendance_today)} hint={`${d.teacher_attendance_today.marked} marked`} icon={CalendarCheck} />
            <Stat label="Fees this month" value={inr(d.month_collection)} icon={IndianRupee} />
            <Stat label="Pending fees" value={inr(d.pending_amount)} hint={`${d.defaulters} defaulter(s)`} icon={AlertCircle} tone="text-red-700" />
            <Stat label="Salary paid this month" value={inr(d.month_salary_paid)} icon={Wallet} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Monthly fee collection"><MoneyChart data={d.fee_series} /></Card>
            <Card title="Student attendance, last 14 days"><AttendanceChart data={d.attendance_series} /></Card>
            <Card title="Salary expenditure"><MoneyChart data={d.salary_series} color="#475569" /></Card>
            <Card title="Pending fee alerts" actions={<Link to="/admin/fees?tab=Defaulters" className="link text-xs">View all</Link>}>
              {d.pending_alerts.length ? <ul className="divide-y">{d.pending_alerts.map((a: any, i: number) => <li key={i} className="flex justify-between px-4 py-2.5"><Link className="link" to={`/admin/students/${a.student_id}`}>{a.full_name}</Link><span className="text-slate-500">{a.class_name}</span><span className="font-medium tabular-nums text-red-700">{inr(a.pending_amount)}</span></li>)}</ul> : <Empty title="No overdue fees" />}
            </Card>
            <Card title="Recent fee transactions">
              {d.recent_transactions.length ? <ul className="divide-y">{d.recent_transactions.map((t: any) => <li key={t.id} className="flex items-center justify-between gap-2 px-4 py-2.5"><div><p className="font-medium">{t.student_name}</p><p className="text-xs text-slate-500">{t.receipt_no} · {fmtDate(t.paid_on)}</p></div><Badge value={t.type} /><span className="font-medium tabular-nums">{inr(t.total_amount)}</span></li>)}</ul> : <Empty title="No transactions yet" />}
            </Card>
            <Card title="Recent admissions">
              {d.recent_admissions.length ? <ul className="divide-y">{d.recent_admissions.map((s: any) => <li key={s.id} className="flex justify-between px-4 py-2.5"><Link className="link" to={`/admin/students/${s.id}`}>{s.full_name}</Link><span className="text-slate-500">{s.admission_no} · {fmtDate(s.admission_date)}</span></li>)}</ul> : <Empty title="No students yet" hint="Create a session and classes, then admit students." />}
            </Card>
          </div>
        </div>
      )}</Query>
    </>
  );
}
