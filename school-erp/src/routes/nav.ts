import { BarChart3, BookOpen, CalendarCheck, CalendarRange, History, IndianRupee, LayoutDashboard, Receipt, School, Settings, UserCog, UserRound, Users, Wallet, AlertCircle, type LucideIcon } from 'lucide-react';
import type { Role } from '../types';

export const NAV: Record<Role, { path: string; label: string; icon: LucideIcon; perm?: import('../types').Permission }[]> = {
  admin: [
    { path: '', label: 'Overview', icon: LayoutDashboard }, { path: 'students', label: 'Students', icon: Users },
    { path: 'teachers', label: 'Teachers', icon: UserRound }, { path: 'accountants', label: 'Accountants', icon: UserCog },
    { path: 'classes', label: 'Classes & Sections', icon: School }, { path: 'fees', label: 'Fee Management', icon: IndianRupee },
    { path: 'salary', label: 'Salary Management', icon: Wallet }, { path: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { path: 'sessions', label: 'Academic Sessions', icon: CalendarRange }, { path: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
    { path: 'settings', label: 'Settings', icon: Settings }, { path: 'audit', label: 'Audit Logs', icon: History },
  ],
  accountant: [
    { path: '', label: 'Dashboard', icon: LayoutDashboard }, { path: 'collect', label: 'Collect Fee', icon: IndianRupee, perm: 'collect_fees' },
    { path: 'receipts', label: 'Receipts & History', icon: Receipt }, { path: 'defaulters', label: 'Fee Defaulters', icon: AlertCircle },
    { path: 'salary', label: 'Salary Payments', icon: Wallet, perm: 'process_salary' }, { path: 'reports', label: 'Financial Reports', icon: BarChart3, perm: 'view_reports' },
  ],
  teacher: [
    { path: '', label: 'Dashboard', icon: LayoutDashboard }, { path: 'profile', label: 'My Profile', icon: UserRound },
    { path: 'classes', label: 'My Classes', icon: BookOpen }, { path: 'students', label: 'Students', icon: Users },
    { path: 'attendance', label: 'Attendance View', icon: CalendarCheck }, { path: 'activity', label: 'My Activity', icon: History },
  ],
};
