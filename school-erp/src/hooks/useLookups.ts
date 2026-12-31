import { useQuery } from '@tanstack/react-query';
import { listClasses, listSessions, listSubjects } from '../services/academics';

export const useSessions = () => {
  const q = useQuery({ queryKey: ['sessions'], queryFn: listSessions });
  return { ...q, sessions: q.data ?? [], current: q.data?.find((s) => s.is_current) };
};
export const useClasses = () => { const q = useQuery({ queryKey: ['classes'], queryFn: listClasses }); return { ...q, classes: q.data ?? [] }; };
export const useSubjects = () => useQuery({ queryKey: ['subjects'], queryFn: listSubjects }).data ?? [];
