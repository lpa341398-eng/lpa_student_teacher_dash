-- Row Level Security, grants and storage
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
revoke select on counters from authenticated;

-- Tables an admin maintains directly (policies below still apply)
grant insert, update, delete on academic_sessions, classes, sections, subjects, teacher_subjects,
  teacher_class_assignments, fee_structures, fee_components, fee_discounts, payment_methods, salary_structures to authenticated;
grant update on students, teachers, accountants, profiles, school_settings to authenticated;
grant insert on teacher_employment_history to authenticated;
-- Money, attendance, enrollment and audit tables have NO write grant: only the checked functions can write them.

do $$ declare t text; begin
  foreach t in array array['profiles','school_settings','academic_sessions','classes','sections','teachers','teacher_employment_history',
    'accountants','subjects','teacher_subjects','teacher_class_assignments','students','fee_discounts','student_enrollments',
    'fee_structures','fee_components','fee_dues','payment_methods','fee_transactions','fee_payment_allocations','salary_structures',
    'salary_records','salary_adjustments','salary_payments','student_attendance','teacher_attendance','audit_logs'] loop
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- Own profile (also lets a deactivated user be told why they are locked out)
create policy own_profile on profiles for select to authenticated using (id = auth.uid());

-- Reference data for any active staff member
create policy staff_read on academic_sessions for select to authenticated using (auth_role() is not null);
create policy staff_read on classes for select to authenticated using (auth_role() is not null);
create policy staff_read on sections for select to authenticated using (auth_role() is not null);
create policy staff_read on subjects for select to authenticated using (auth_role() is not null);

-- Accountant
create policy finance_read on school_settings for select to authenticated using (is_finance());
create policy finance_read on payment_methods for select to authenticated using (is_finance());
create policy finance_read on fee_structures for select to authenticated using (is_finance());
create policy finance_read on fee_components for select to authenticated using (is_finance());
create policy finance_read on fee_discounts for select to authenticated using (is_finance());
create policy finance_read on fee_dues for select to authenticated using (is_finance());
create policy finance_read on fee_transactions for select to authenticated using (is_finance());
create policy finance_read on fee_payment_allocations for select to authenticated using (is_finance());
create policy salary_read on salary_records for select to authenticated using (has_perm('process_salary'));
create policy salary_read on salary_payments for select to authenticated using (has_perm('process_salary'));
create policy salary_read on salary_adjustments for select to authenticated using (has_perm('process_salary'));
create policy own_accountant on accountants for select to authenticated using (profile_id = auth.uid() and auth_role()='accountant');

-- Teacher: own data only
create policy own_teacher on teachers for select to authenticated using (id = current_teacher_id());
create policy own_history on teacher_employment_history for select to authenticated using (teacher_id = current_teacher_id());
create policy own_subjects on teacher_subjects for select to authenticated using (teacher_id = current_teacher_id());
create policy own_assignments on teacher_class_assignments for select to authenticated using (teacher_id = current_teacher_id());
create policy own_attendance on teacher_attendance for select to authenticated using (teacher_id = current_teacher_id());
create policy class_attendance on student_attendance for select to authenticated
  using (session_id = current_session_id() and teacher_has_section(class_id, section_id));

create function teacher_salary_visible(p_teacher uuid) returns boolean language sql stable security definer set search_path=public as
$$ select p_teacher = current_teacher_id() and (select teacher_can_view_salary from school_settings where id=1) $$;
create policy own_salary on salary_structures for select to authenticated using (teacher_salary_visible(teacher_id));
create policy own_salary on salary_records for select to authenticated using (teacher_salary_visible(teacher_id));
create policy own_salary on salary_payments for select to authenticated using (teacher_salary_visible(teacher_id));
create policy own_salary on salary_adjustments for select to authenticated using
  (exists(select 1 from salary_records r where r.id=record_id and teacher_salary_visible(r.teacher_id)));

-- Everyone active can read their own activity
create policy own_activity on audit_logs for select to authenticated using (user_id = auth.uid() and auth_role() is not null);

-- Function execution: nothing is public; internal helpers are not callable from the API
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  auth_role(), is_admin(), has_perm(text), is_finance(), current_teacher_id(), current_session_id(), today_local(),
  teacher_has_section(uuid,uuid), teacher_has_student(uuid), teacher_salary_visible(uuid),
  log_login(), log_receipt_event(uuid,text), apply_fee_structure(uuid,boolean), admit_student(jsonb),
  set_enrollment(uuid,uuid,uuid,uuid,int,boolean,uuid), remove_student(uuid),
  promote_students(uuid,uuid[],text,uuid,uuid,uuid), complete_class(uuid,uuid), set_current_session(uuid),
  fee_ledger(uuid), collect_fee(jsonb), refund_fee(uuid,jsonb,text), void_fee(uuid,text), correct_fee_details(uuid,uuid,text,text),
  search_fee_students(text,uuid), fee_defaulters(uuid,uuid,uuid,date,text),
  generate_salary_records(date), add_salary_adjustment(uuid,text,numeric,text), process_salary_payment(jsonb),
  save_student_attendance(uuid,date,jsonb), save_teacher_attendance(date,jsonb),
  school_info(), teacher_my_classes(), teacher_students(), teacher_update_student(uuid,jsonb), teacher_add_student(jsonb),
  teacher_set_removed(uuid,boolean,text), review_class_request(uuid,boolean), finance_summary(), admin_dashboard()
to authenticated;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Storage: private photos, public school logo
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('photos','photos',false,2097152,'{image/jpeg,image/png,image/webp}'),
  ('branding','branding',true,1048576,'{image/jpeg,image/png}')
on conflict (id) do nothing;

create function can_view_photo(p_name text) returns boolean language plpgsql stable security definer set search_path=public as $$
declare kind text := split_part(p_name,'/',1); rid uuid;
begin
  begin rid := split_part(p_name,'/',2)::uuid; exception when others then return false; end;
  if kind='students' then return teacher_has_student(rid); end if;
  if kind='teachers' then return coalesce(rid = current_teacher_id(), false); end if;
  return false;
end $$;
revoke execute on function can_view_photo(text) from public, anon;
grant execute on function can_view_photo(text) to authenticated;

create policy photos_admin on storage.objects for all to authenticated
  using (bucket_id in ('photos','branding') and is_admin()) with check (bucket_id in ('photos','branding') and is_admin());
create policy photos_teacher_read on storage.objects for select to authenticated
  using (bucket_id='photos' and can_view_photo(name));
