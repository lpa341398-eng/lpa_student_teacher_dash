import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { queryClient } from '../lib/query';
import { must, rpc } from '../services/db';
import type { Permission, Profile } from '../types';

interface Auth {
  loading: boolean; profile: Profile | null; recovering: boolean;
  signIn: (email: string, password: string) => Promise<void>; signOut: () => Promise<void>; can: (p: Permission) => boolean;
}
const Ctx = createContext<Auth>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setUserId(data.session?.user.id ?? null); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setUserId(session?.user.id ?? null);
      if (event === 'SIGNED_OUT') queryClient.clear();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // The role always comes from the database. Re-checked periodically so deactivation takes effect in the UI too.
  const q = useQuery({
    queryKey: ['me', userId], enabled: !!userId, refetchInterval: 60_000,
    queryFn: () => must<Profile | null>(supabase.from('profiles').select('*').eq('id', userId!).maybeSingle()),
  });
  const profile = userId && q.data?.is_active ? q.data : null;

  useEffect(() => {
    if (userId && q.isSuccess && !q.data?.is_active) {
      toast.error(q.data ? 'Your account has been deactivated. Contact the administrator.' : 'No school account is linked to this login.');
      supabase.auth.signOut();
    }
  }, [userId, q.isSuccess, q.data]);

  const value: Auth = {
    loading: !ready || (!!userId && q.isLoading), profile, recovering,
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(/banned/i.test(error.message) ? 'Your account has been deactivated' : error.message);
      await rpc('log_login').catch(() => undefined);
    },
    signOut: async () => { await supabase.auth.signOut(); queryClient.clear(); },
    can: (p) => profile?.role === 'admin' || !!profile?.permissions?.[p],
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
