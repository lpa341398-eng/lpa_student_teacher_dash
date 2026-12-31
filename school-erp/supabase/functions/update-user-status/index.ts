import { HttpError, requireAdmin, serve } from '../_shared/common.ts';

// Account administration: activate/deactivate, reset password, change email
serve(async (req, b) => {
  const { admin, me } = await requireAdmin(req);
  const { user_id, action } = b;
  const { data: target } = await admin.from('profiles').select('id, role, email, full_name').eq('id', user_id).single();
  if (!target) throw new HttpError(404, 'User not found');
  const check = (r: { error: any }) => { if (r.error) throw new Error(r.error.message); };

  if (action === 'activate' || action === 'deactivate') {
    const active = action === 'activate';
    if (!active && target.id === me.id) throw new HttpError(400, 'You cannot deactivate your own account');
    // The profile flag is read by every RLS policy, so access stops immediately even with a live token
    check(await admin.from('profiles').update({ is_active: active }).eq('id', user_id));
    check(await admin.auth.admin.updateUserById(user_id, { ban_duration: active ? 'none' : '876000h' }));
    if (target.role === 'teacher') {
      const { data: t } = await admin.from('teachers').select('id').eq('profile_id', user_id).single();
      if (t) {
        const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
        check(await admin.from('teachers').update({ leaving_date: active ? null : today }).eq('id', t.id));
        check(await admin.from('teacher_employment_history').insert({ teacher_id: t.id,
          event: active ? 'Reactivated' : 'Deactivated', event_date: today, note: b.note }));
      }
    }
  } else if (action === 'reset_password') {
    if (!b.password || b.password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    check(await admin.auth.admin.updateUserById(user_id, { password: b.password }));
  } else if (action === 'change_email') {
    check(await admin.auth.admin.updateUserById(user_id, { email: b.email, email_confirm: true }));
    check(await admin.from('profiles').update({ email: b.email.toLowerCase() }).eq('id', user_id));
  } else throw new HttpError(400, 'Unknown action');

  await admin.from('audit_logs').insert({ user_id: me.id, user_role: me.role, user_name: me.full_name,
    action: `${target.role}.${action}`, entity_type: target.role, entity_id: user_id, details: { user: target.full_name } });
  return { ok: true };
});
