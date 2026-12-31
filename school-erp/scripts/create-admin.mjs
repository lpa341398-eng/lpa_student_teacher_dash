// One-time bootstrap of the first admin. The service role key stays in your terminal; it is never bundled.
// Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_NAME="..." npm run create-admin
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = 'Administrator' } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !ADMIN_EMAIL || (ADMIN_PASSWORD ?? '').length < 8) {
  console.error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters).');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { count, error: e0 } = await db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin');
if (e0) { console.error('Cannot read profiles. Did you run the migrations?', e0.message); process.exit(1); }
if (count) { console.error('An admin already exists. Nothing changed.'); process.exit(1); }
const { data, error } = await db.auth.admin.createUser({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD, email_confirm: true });
if (error) { console.error(error.message); process.exit(1); }
const { error: e2 } = await db.from('profiles').insert({ id: data.user.id, role: 'admin', full_name: ADMIN_NAME, email: ADMIN_EMAIL.toLowerCase() });
if (e2) { await db.auth.admin.deleteUser(data.user.id); console.error(e2.message); process.exit(1); }
console.log('Admin created:', ADMIN_EMAIL);
