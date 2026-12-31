import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

/** Runs a write, reports the outcome, and refreshes every view so figures never go stale. */
export function useAction<A = void, R = unknown>(fn: (arg: A) => Promise<R>, success?: string, after?: (r: R, arg: A) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, arg) => { if (success) toast.success(success); qc.invalidateQueries(); after?.(r, arg); },
    onError: (e: Error) => { toast.error(e.message); },
  });
}
