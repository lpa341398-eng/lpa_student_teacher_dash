import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Loading } from '../components/ui';
import AppLayout from '../layouts/AppLayout';
import { ForgotPassword, Login, ResetPassword } from '../pages/auth/AuthPages';
import { NAV } from './nav';
import type { Permission, Role } from '../types';

const page = (load: () => Promise<any>, name = 'default') => lazy(async () => ({ default: (await load())[name] }));
const teacher = () => import('../pages/teacher/TeacherPages');
const PAGES: Record<Role, Record<string, React.ComponentType>> = {
  admin: {
    '': page(() => import('../pages/admin/Overview')), students: page(() => import('../pages/admin/Students')), 'students/:id': page(() => import('../pages/admin/StudentProfile')),
    teachers: page(() => import('../pages/admin/Teachers')), 'teachers/:id': page(() => import('../pages/admin/TeacherProfile')), accountants: page(() => import('../pages/admin/Accountants')),
    classes: page(() => import('../pages/admin/Classes')), fees: page(() => import('../pages/shared/FeeManagement')), salary: page(() => import('../pages/shared/Salary')),
    attendance: page(() => import('../pages/shared/Attendance')), sessions: page(() => import('../pages/admin/Sessions')), reports: page(() => import('../pages/shared/Reports')),
    settings: page(() => import('../pages/admin/Settings')), audit: page(() => import('../pages/admin/AuditLogs')),
  },
  accountant: {
    '': page(() => import('../pages/accountant/Dashboard')), collect: page(() => import('../pages/shared/CollectFee')), receipts: page(() => import('../pages/shared/Receipts')),
    defaulters: page(() => import('../pages/shared/Defaulters')), salary: page(() => import('../pages/shared/Salary')), reports: page(() => import('../pages/shared/Reports')),
  },
  teacher: {
    '': page(teacher, 'TeacherDashboard'), profile: page(teacher, 'TeacherProfilePage'), classes: page(teacher, 'TeacherClasses'),
    students: page(teacher, 'TeacherStudents'), attendance: page(teacher, 'TeacherAttendanceView'), activity: page(teacher, 'TeacherActivity'),
  },
};

// Convenience only: the database policies are what actually protect the data.
function Guard({ role }: { role: Role }) {
  const { profile, loading } = useAuth();
  if (loading) return <Loading />;
  if (!profile) return <Navigate to="/login" replace />;
  if (profile.role !== role) return <Navigate to={`/${profile.role}`} replace />;
  return <AppLayout />;
}
function Allow({ perm, children }: { perm?: Permission; children: React.ReactNode }) {
  const { can, profile } = useAuth();
  return !perm || can(perm) ? <>{children}</> : <Navigate to={`/${profile!.role}`} replace />;
}

export default function AppRoutes() {
  const { recovering } = useAuth();
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={recovering ? <Navigate to="/reset-password" replace /> : <Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        {(Object.keys(PAGES) as Role[]).map((role) => (
          <Route key={role} path={`/${role}`} element={<Guard role={role} />}>
            {Object.entries(PAGES[role]).map(([path, Page]) => {
              const el = <Allow perm={NAV[role].find((n) => n.path === path.split('/')[0])?.perm}><Page /></Allow>;
              return path ? <Route key={path} path={path} element={el} /> : <Route key="index" index element={el} />;
            })}
            <Route path="*" element={<Navigate to={`/${role}`} replace />} />
          </Route>
        ))}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  );
}
