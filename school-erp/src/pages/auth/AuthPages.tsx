import { useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Loading } from '../../components/ui';
import { supabase, isConfigured } from '../../lib/supabase';

const Shell = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex min-h-screen items-center justify-center bg-nav p-4">
    <div className="card w-full max-w-sm p-7">
      <div className="mb-5 flex items-center gap-2 text-brand-700"><GraduationCap /><span className="font-semibold">School ERP</span></div>
      <h1 className="mb-5 text-lg font-semibold">{title}</h1>
      {!isConfigured && <p className="mb-4 rounded-md bg-amber-50 p-3 text-amber-800">Supabase is not configured. Copy .env.example to .env, add your project URL and anon key, then restart.</p>}
      {children}
    </div>
  </div>
);
const Err = ({ m }: { m?: string }) => (m ? <p className="mt-1 text-xs text-red-600" role="alert">{m}</p> : null);

export function Login() {
  const { profile, loading, signIn } = useAuth();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(1, 'Enter your password') })),
    defaultValues: { email: '', password: '' },
  });
  if (loading) return <Loading />;
  if (profile) return <Navigate to={`/${profile.role}`} replace />;
  return (
    <Shell title="Sign in to your account">
      <form noValidate className="space-y-4" onSubmit={handleSubmit(async (v) => { try { await signIn(v.email, v.password); } catch (e) { toast.error((e as Error).message); } })}>
        <label className="block text-xs font-medium text-slate-600">Email<input type="email" autoComplete="username" className="input mt-1" {...register('email')} /><Err m={errors.email?.message} /></label>
        <label className="block text-xs font-medium text-slate-600">Password<input type="password" autoComplete="current-password" className="input mt-1" {...register('password')} /><Err m={errors.password?.message} /></label>
        <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
        <Link to="/forgot-password" className="link block text-center text-xs">Forgot password?</Link>
      </form>
    </Shell>
  );
}
export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Shell title="Reset your password">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        setBusy(false);
        if (error) toast.error(error.message); else toast.success('If that account exists, a reset link has been emailed.');
      }}>
        <label className="block text-xs font-medium text-slate-600">Email<input type="email" required className="input mt-1" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
        <Link to="/login" className="link block text-center text-xs">Back to sign in</Link>
      </form>
    </Shell>
  );
}
export function ResetPassword() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const { profile, loading } = useAuth();
  const navigate = useNavigate();
  if (loading) return <Loading />;
  return (
    <Shell title="Choose a new password">
      {!profile ? <p>This reset link is invalid or has expired. <Link to="/forgot-password" className="link">Request a new one</Link></p> :
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true);
          const { error } = await supabase.auth.updateUser({ password });
          setBusy(false);
          if (error) toast.error(error.message); else { toast.success('Password updated'); navigate(`/${profile.role}`); }
        }}>
          <label className="block text-xs font-medium text-slate-600">New password<input type="password" minLength={8} required autoComplete="new-password" className="input mt-1" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <Button type="submit" className="w-full" loading={busy}>Update password</Button>
        </form>}
    </Shell>
  );
}
