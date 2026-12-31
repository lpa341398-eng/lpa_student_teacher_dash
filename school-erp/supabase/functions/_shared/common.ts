import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const origin = Deno.env.get('ALLOWED_ORIGIN') ?? '*';
export const cors = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Works with the new publishable/secret keys and with the legacy anon/service_role keys
const key = (modern: string, legacy: string) => {
  const set = Deno.env.get(modern);
  return (set && JSON.parse(set).default) || Deno.env.get(legacy)!;
};
const publicKey = () => key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const secretKey = () => key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

/** Client acting as the caller: every database permission check applies. */
export const userClient = (req: Request) =>
  createClient(Deno.env.get('SUPABASE_URL')!, publicKey(), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });

/** Privileged client. The service role key exists only in the function environment. */
export const adminClient = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), { auth: { persistSession: false } });

/** Verifies the JWT and that the caller is an active admin, using the database profile. */
export async function requireAdmin(req: Request) {
  const { data: { user } } = await userClient(req).auth.getUser();
  if (!user) throw new HttpError(401, 'Please sign in again');
  const admin = adminClient();
  const { data: me } = await admin.from('profiles').select('id, role, full_name, is_active').eq('id', user.id).single();
  if (!me?.is_active || me.role !== 'admin') throw new HttpError(403, 'Only an active admin can do this');
  return { admin, me };
}

export function serve(handler: (req: Request, body: any) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    try {
      if (req.method !== 'POST') throw new HttpError(405, 'Use POST');
      return json(await handler(req, await req.json()));
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 400;
      return json({ error: (e as Error).message ?? 'Request failed' }, status);
    }
  });
}
