import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, IndianRupee, Users, Wallet } from 'lucide-react';
import { financeSummary } from '../../services/portal';
import { useAuth } from '../../contexts/AuthContext';
import { Badge, Card, Empty, PageHeader, Query, Stat } from '../../components/ui';
import { MoneyChart } from '../../components/charts';
import { fmtDate, inr } from '../../utils/format';

export default function Dashboard() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['finance-summary'], queryFn: financeSummary });
  return (
    <>
      <PageHeader title="Accounts Dashboard" actions={can('collect_fees') && <Link to="/accountant/collect" className="rounded-md bg-brand-600 px-3.5 py-2 font-medium text-white hover:bg-brand-700">Collect fee</Link>} />
      <Query q={q}>{(d) => <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Total fee collected" value={inr(d.total_collected)} icon={IndianRupee} />
          <Stat label="Today's collection" value={inr(d.today_collection)} icon={IndianRupee} />
          <Stat label="This month" value={inr(d.month_collection)} icon={IndianRupee} />
          <Stat label="Pending fees" value={inr(d.pending_amount)} icon={AlertCircle} tone="text-red-700" />
          <Stat label="Fee defaulters" value={d.defaulters} icon={Users} hint={<Link className="link" to="/accountant/defaulters">View list</Link>} />
          {can('process_salary') && <Stat label="Salary paid this month" value={inr(d.month_salary_paid)} icon={Wallet} hint={`${inr(d.salary_pending)} outstanding`} />}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Monthly fee collection"><MoneyChart data={d.fee_series} /></Card>
          {can('process_salary') && <Card title="Salary payments" actions={<Link to="/accountant/salary" className="link text-xs">Open</Link>}><MoneyChart data={d.salary_series} color="#475569" /></Card>}
          <Card title="Recent transactions" actions={<Link to="/accountant/receipts" className="link text-xs">View all</Link>}>
            {d.recent_transactions.length ? <ul className="divide-y">{d.recent_transactions.map((t: any) => <li key={t.id} className="flex items-center justify-between gap-2 px-4 py-2.5"><div><p className="font-medium">{t.student_name}</p><p className="text-xs text-slate-500">{t.receipt_no} · {fmtDate(t.paid_on)} · {t.method_name}</p></div><Badge value={t.type} /><span className="font-medium tabular-nums">{inr(t.total_amount)}</span></li>)}</ul> : <Empty title="No transactions yet" />}
          </Card>
        </div>
      </div>}</Query>
    </>
  );
}
