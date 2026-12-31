import { supabase } from '../lib/supabase';

/** Turns database errors into messages a school user can act on. */
export function friendly(e: { message?: string; code?: string } | null | undefined): Error {
  const m = e?.message ?? 'Something went wrong';
  if (e?.code === '23505') return new Error(/roll/.test(m) ? 'That roll number is already used in this section' : /one_current/.test(m) ? 'Another session is already current' : 'This record already exists (duplicate value)');
  if (e?.code === '23503') return new Error('This record has linked history and cannot be deleted. Archive it instead.');
  if (e?.code === '42501') return new Error('You do not have permission to do this');
  if (e?.code === '23514') return new Error('A value is outside the allowed range');
  if (/Failed to fetch/i.test(m)) return new Error('Cannot reach the server. Check your internet connection.');
  return new Error(m);
}
export async function must<T = any>(q: PromiseLike<{ data: any; error: any }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw friendly(error);
  return data as T;
}
/** Reads every row (Supabase returns at most 1000 per request). */
export async function fetchAll<T>(build: () => { range: (a: number, b: number) => PromiseLike<{ data: any; error: any }> }): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await must<T[]>(build().range(from, from + 999));
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
export const rpc = <T = any>(fn: string, args?: Record<string, unknown>) => must<T>(supabase.rpc(fn, args));

export async function invoke<T = any>(fn: string, body: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body: body as Record<string, unknown> });
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? 'The server function failed. Check that Edge Functions are deployed.');
  }
  return data as T;
}
