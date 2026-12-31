import { createContext, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertTriangle, Inbox, Loader2, X, type LucideIcon } from 'lucide-react';
import { titleCase } from '../utils/format';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const styles: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 border-transparent',
  secondary: 'bg-white text-slate-700 hover:bg-slate-50 border-slate-300',
  danger: 'bg-red-600 text-white hover:bg-red-700 border-transparent',
  ghost: 'text-slate-600 hover:bg-slate-100 border-transparent',
};
export function Button({ variant = 'primary', loading, icon: Icon, children, className = '', small, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; icon?: LucideIcon; small?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || loading}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${small ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm'} ${styles[variant]} ${className}`}>
      {loading ? <Loader2 size={15} className="animate-spin" /> : Icon && <Icon size={15} />}{children}
    </button>
  );
}
export const Card = ({ title, actions, children, className = '' }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`card ${className}`}>
    {title && <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3"><h2 className="font-semibold text-slate-900">{title}</h2><div className="flex gap-2">{actions}</div></header>}
    {children}
  </section>
);
export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-xl font-semibold text-slate-900">{title}</h1>{subtitle && <p className="mt-0.5 text-slate-500">{subtitle}</p>}</div>
    <div className="flex flex-wrap gap-2">{actions}</div>
  </div>
);
export const Stat = ({ label, value, hint, icon: Icon, tone = 'text-slate-900' }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon; tone?: string }) => (
  <div className="card p-4">
    <div className="flex items-center justify-between text-slate-500"><span className="text-xs font-medium uppercase tracking-wide">{label}</span>{Icon && <Icon size={16} />}</div>
    <div className={`mt-2 text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
    {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
  </div>
);
const tones: Record<string, string> = {
  active: 'green', present: 'green', paid: 'green', completed: 'green', payment: 'green',
  partial: 'amber', partially_paid: 'amber', half_day: 'amber', leave: 'blue', upcoming: 'slate', pending: 'amber', partially_refunded: 'amber', refund: 'amber',
  absent: 'red', overdue: 'red', unpaid: 'red', inactive: 'red', voided: 'red', reversal: 'red', refunded: 'red', transferred: 'blue', passed_out: 'blue', archived: 'slate',
};
const toneClass: Record<string, string> = { green: 'bg-emerald-50 text-emerald-700 ring-emerald-200', amber: 'bg-amber-50 text-amber-800 ring-amber-200', red: 'bg-red-50 text-red-700 ring-red-200', blue: 'bg-sky-50 text-sky-700 ring-sky-200', slate: 'bg-slate-100 text-slate-600 ring-slate-200' };
export const Badge = ({ value, label }: { value: string; label?: string }) => (
  <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${toneClass[tones[value] ?? 'slate']}`}>{label ?? titleCase(value)}</span>
);
export const Loading = () => <div className="flex items-center justify-center gap-2 p-10 text-slate-500" role="status"><Loader2 className="animate-spin" size={18} />Loading…</div>;
export const Empty = ({ title = 'Nothing here yet', hint }: { title?: string; hint?: string }) => (
  <div className="flex flex-col items-center p-10 text-center text-slate-500"><Inbox size={28} className="mb-2 text-slate-400" /><p className="font-medium text-slate-700">{title}</p>{hint && <p className="mt-1">{hint}</p>}</div>
);
export const ErrorState = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div className="flex flex-col items-center p-10 text-center"><AlertTriangle className="mb-2 text-red-500" /><p className="mb-3 text-slate-700">{(error as Error)?.message ?? 'Could not load data'}</p>{retry && <Button variant="secondary" onClick={retry}>Try again</Button>}</div>
);
export function Query<T>({ q, children }: { q: { data: T | undefined; error: unknown; isLoading: boolean; refetch: () => unknown }; children: (data: T) => ReactNode }) {
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (q.isLoading || q.data === undefined) return <Loading />;
  return <>{children(q.data)}</>;
}
export function Tabs({ tabs, value, onChange }: { tabs: string[]; value: string; onChange: (t: string) => void }) {
  return <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">{tabs.map((t) => (
    <button key={t} role="tab" aria-selected={t === value} onClick={() => onChange(t)}
      className={`whitespace-nowrap border-b-2 px-3 py-2 font-medium ${t === value ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t}</button>))}</div>;
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} className={`w-[calc(100%-2rem)] rounded-lg p-0 shadow-xl backdrop:bg-slate-900/50 ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
      <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3"><h2 className="font-semibold">{title}</h2><button aria-label="Close" onClick={onClose} className="rounded p-1 hover:bg-slate-100"><X size={18} /></button></header>
      <div className="max-h-[75vh] overflow-y-auto p-5">{children}</div>
    </dialog>
  );
}

type Ask = { title: string; message: string; confirm?: string; danger?: boolean };
const ConfirmContext = createContext<(a: Ask) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(Ask & { done: (v: boolean) => void }) | null>(null);
  const close = (v: boolean) => { state?.done(v); setState(null); };
  return (
    <ConfirmContext.Provider value={(a) => new Promise((done) => setState({ ...a, done }))}>
      {children}
      {state && <Modal title={state.title} onClose={() => close(false)}>
        <p className="mb-5 text-slate-600">{state.message}</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => close(false)}>Cancel</Button><Button variant={state.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{state.confirm ?? 'Confirm'}</Button></div>
      </Modal>}
    </ConfirmContext.Provider>
  );
}
export const FilterSelect = ({ label, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all?: string }) => (
  <label className="text-xs font-medium text-slate-500">{label}
    <select className="input mt-1 min-w-36 font-normal text-slate-800" value={value} onChange={(e) => onChange(e.target.value)}>
      {all !== undefined && <option value="">{all}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </label>
);
export const FilterInput = ({ label, type, value, onChange }: { label: string; type: string; value: string; onChange: (v: string) => void }) => (
  <label className="text-xs font-medium text-slate-500">{label}<input className="input mt-1 font-normal text-slate-800" type={type} value={value} onChange={(e) => onChange(e.target.value)} /></label>
);
export const Filters = ({ children }: { children: ReactNode }) => <div className="mb-4 flex flex-wrap items-end gap-3">{children}</div>;
