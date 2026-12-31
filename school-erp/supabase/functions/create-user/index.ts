import { HttpError, requireAdmin, serve } from '../_shared/common.ts';

serve(async (req, b) => {
  const { admin, me } = await requireAdmin(req);
  const { role, email, password, full_name, phone, address, joining_date, qualification, monthly_salary, subject_ids, permissions } = b;
  if (role !== 'teacher' && role !== 'accountant') throw new HttpError(400, 'Role must be teacher or accountant');
  if (!email || !full_name?.trim()) throw new HttpError(400, 'Name and email are required');
  if (!password || password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');

  const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new HttpError(400, error.message);
  const id = created.user.id;
  const must = <T extends { error: any }>(r: T) => { if (r.error) throw new Error(r.error.message); return r as any; };

  let teacherId: string | null = null;
  try {
    must(await admin.from('profiles').insert({ id, role, full_name: full_name.trim(), email: email.toLowerCase(), phone,
      permissions: role === 'accountant' ? permissions ?? {} : {} }));
    const code = must(await admin.rpc('make_code', { p_prefix: role === 'teacher' ? 'TCH' : 'ACC' })).data;
    const joined = joining_date || new Date().toISOString().slice(0, 10);
    if (role === 'teacher') {
      teacherId = must(await admin.from('teachers').insert({ profile_id: id, teacher_code: code, address, qualification,
        joining_date: joined }).select('id').single()).data.id;
      if (Number(monthly_salary) > 0) must(await admin.from('salary_structures').insert({ teacher_id: teacherId,
        monthly_salary: Number(monthly_salary), effective_from: joined.slice(0, 8) + '01', created_by: me.id }));
      if (subject_ids?.length) must(await admin.from('teacher_subjects').insert(
        subject_ids.map((s: string) => ({ teacher_id: teacherId, subject_id: s }))));
      must(await admin.from('teacher_employment_history').insert({ teacher_id: teacherId, event: 'Joined', event_date: joined }));
    } else {
      must(await admin.from('accountants').insert({ profile_id: id, accountant_code: code, address, joining_date: joined }));
    }
  } catch (e) {
    // Roll back so a half-created account never remains
    if (teacherId) {
      for (const t of ['salary_structures', 'teacher_subjects', 'teacher_employment_history'])
        await admin.from(t).delete().eq('teacher_id', teacherId);
      await admin.from('teachers').delete().eq('id', teacherId);
    }
    await admin.from('accountants').delete().eq('profile_id', id);
    await admin.from('profiles').delete().eq('id', id);
    await admin.auth.admin.deleteUser(id);
    throw e;
  }
  await admin.from('audit_logs').insert({ user_id: me.id, user_role: me.role, user_name: me.full_name,
    action: `${role}.create`, entity_type: role, entity_id: id, details: { email, full_name } });
  return { id };
});
