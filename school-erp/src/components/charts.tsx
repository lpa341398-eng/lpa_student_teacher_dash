import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { format, parseISO } from 'date-fns';
import { Empty } from './ui';
import { inr } from '../utils/format';

const axis = { tick: { fontSize: 11, fill: '#64748b' }, tickLine: false, axisLine: false };
export function MoneyChart({ data, color = '#3f4fbf' }: { data: { month: string; amount: number }[]; color?: string }) {
  if (!data?.some((d) => Number(d.amount) !== 0)) return <Empty title="No payments recorded yet" />;
  return (
    <div className="h-64 p-3"><ResponsiveContainer>
      <BarChart data={data.map((d) => ({ label: format(parseISO(d.month), 'MMM yy'), amount: Number(d.amount) }))}>
        <CartesianGrid stroke="#eef1f6" vertical={false} /><XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={56} tickFormatter={(v) => new Intl.NumberFormat('en-IN', { notation: 'compact' }).format(v)} />
        <Tooltip formatter={(v) => [inr(v as number), 'Amount']} /><Bar dataKey="amount" fill={color} radius={[3, 3, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer></div>
  );
}
export function AttendanceChart({ data }: { data: { date: string; percent: number | null }[] }) {
  if (!data?.some((d) => d.percent !== null)) return <Empty title="No attendance marked in the last 14 days" />;
  return (
    <div className="h-64 p-3"><ResponsiveContainer>
      <LineChart data={data.map((d) => ({ label: format(parseISO(d.date), 'dd MMM'), percent: d.percent }))}>
        <CartesianGrid stroke="#eef1f6" vertical={false} /><XAxis dataKey="label" {...axis} /><YAxis {...axis} width={36} domain={[0, 100]} unit="%" />
        <Tooltip formatter={(v) => [`${v}%`, 'Attendance']} /><Line dataKey="percent" stroke="#0f766e" strokeWidth={2} dot={{ r: 3 }} connectNulls />
      </LineChart>
    </ResponsiveContainer></div>
  );
}
