import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, ChevronDown, ChevronRight, GraduationCap, KeyRound, LogOut, Menu, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { NAV } from '../routes/nav';
import { FormModal } from '../components/FormModal';
import { useAction } from '../hooks/useAction';
import { supabase } from '../lib/supabase';
import { adminDashboard, financeSummary, myStudents, schoolInfo } from '../services/portal';
import { titleCase } from '../utils/format';

function useNotices(role: string) {
  return useQuery({
    queryKey: ['notices', role], refetchInterval: 120_000,
    queryFn: async () => {
      const out: { text: string; to: string }[] = [];
      if (role === 'admin') {
        const d = await adminDashboard();
        if (d.class_requests) out.push({ text: `${d.class_requests} class request(s) from teachers`, to: '/admin/students?tab=requests' });
        if (d.defaulters) out.push({ text: `${d.defaulters} student(s) have overdue fees`, to: '/admin/fees?tab=Defaulters' });
        if (d.active_students && !d.student_attendance_today.marked) out.push({ text: 'Student attendance not marked today', to: '/admin/attendance' });
      } else if (role === 'accountant') {
        const d = await financeSummary();
        if (d.defaulters) out.push({ text: `${d.defaulters} student(s) have overdue fees`, to: '/accountant/defaulters' });
        if (Number(d.salary_pending) > 0) out.push({ text: 'Salary payments are outstanding', to: '/accountant/salary' });
      } else {
        const s = await myStudents();
        const pending = s.filter((x) => !x.is_official || x.removed_at).length;
        if (pending) out.push({ text: `${pending} change(s) awaiting admin approval`, to: '/teacher/students' });
      }
      return out;
    },
  });
}

export default function AppLayout() {
  const { profile, signOut, can } = useAuth();
  const role = profile!.role;
  const nav = NAV[role].filter((n) => !n.perm || can(n.perm));
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<'user' | 'bell' | null>(null);
  const [password, setPassword] = useState(false);
  const [term, setTerm] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const school = useQuery({ queryKey: ['school'], queryFn: schoolInfo }).data;
  const notices = useNotices(role).data ?? [];
  const change = useAction(async (p: string) => { const { error } = await supabase.auth.updateUser({ password: p }); if (error) throw error; }, 'Password changed');
  useEffect(() => { setOpen(false); setMenu(null); }, [location]);

  const parts = location.pathname.split('/').filter(Boolean);
  const section = nav.find((n) => n.path === (parts[1] ?? ''));
  const searchTarget = role === 'accountant' ? (can('collect_fees') ? '/accountant/collect' : '/accountant/receipts') : `/${role}/students`;

  return (
    <div className="min-h-screen lg:pl-60">
      {open && <div className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-nav text-slate-300 transition-transform lg:translate-x-0 ${open ? '' : '-translate-x-full'}`}>
        <div className="flex h-14 items-center gap-2.5 border-b border-white/10 px-4 text-white"><GraduationCap size={22} /><span className="truncate font-semibold">{school?.school_name ?? 'School ERP'}</span></div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
          {nav.map((n) => <NavLink key={n.path} to={`/${role}${n.path ? `/${n.path}` : ''}`} end={!n.path}
            className={({ isActive }) => `flex items-center gap-3 rounded-md px-3 py-2 ${isActive ? 'bg-brand-600 text-white' : 'hover:bg-nav-hover hover:text-white'}`}><n.icon size={17} />{n.label}</NavLink>)}
        </nav>
        <div className="border-t border-white/10 px-4 py-3 text-xs text-slate-400">{titleCase(role)} portal</div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4">
        <button className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={20} /></button>
        <form className="relative max-w-sm flex-1" onSubmit={(e) => { e.preventDefault(); if (term.trim()) navigate(`${searchTarget}?q=${encodeURIComponent(term.trim())}`); }}>
          <Search size={15} className="absolute left-2.5 top-2.5 text-slate-400" /><input className="input pl-8" placeholder="Search students…" aria-label="Search students" value={term} onChange={(e) => setTerm(e.target.value)} />
        </form>
        <div className="ml-auto flex items-center gap-1">
          <div className="relative">
            <button aria-label="Notifications" className="relative rounded-md p-2 hover:bg-slate-100" onClick={() => setMenu(menu === 'bell' ? null : 'bell')}><Bell size={18} />{notices.length > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500" />}</button>
            {menu === 'bell' && <div className="card absolute right-0 mt-1 w-72 py-1">{notices.length ? notices.map((n) => <Link key={n.text} to={n.to} className="block px-4 py-2 hover:bg-slate-50">{n.text}</Link>) : <p className="px-4 py-3 text-slate-500">No notifications</p>}</div>}
          </div>
          <div className="relative">
            <button className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-slate-100" onClick={() => setMenu(menu === 'user' ? null : 'user')}>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">{profile!.full_name.slice(0, 1).toUpperCase()}</span>
              <span className="hidden max-w-32 truncate sm:block">{profile!.full_name}</span><ChevronDown size={14} />
            </button>
            {menu === 'user' && <div className="card absolute right-0 mt-1 w-60 py-1">
              <p className="truncate border-b border-slate-100 px-4 py-2 text-xs text-slate-500">{profile!.email}</p>
              <button className="flex w-full items-center gap-2 px-4 py-2 hover:bg-slate-50" onClick={() => { setPassword(true); setMenu(null); }}><KeyRound size={15} />Change password</button>
              <button className="flex w-full items-center gap-2 px-4 py-2 text-red-600 hover:bg-red-50" onClick={signOut}><LogOut size={15} />Sign out</button>
            </div>}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1 text-xs text-slate-500">
          <Link to={`/${role}`} className="hover:text-slate-800">Home</Link>
          {section?.path && <><ChevronRight size={12} /><Link to={`/${role}/${section.path}`} className="hover:text-slate-800">{section.label}</Link></>}
          {parts[2] && <><ChevronRight size={12} /><span>Details</span></>}
        </nav>
        <Outlet />
      </main>
      {password && <FormModal title="Change password" onClose={() => setPassword(false)} fields={[{ name: 'password', label: 'New password', type: 'password', required: true }]} onSubmit={(v) => change.mutateAsync(v.password)} />}
    </div>
  );
}
