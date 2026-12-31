-- Role helpers, business logic (atomic), audit
create function auth_role() returns user_role language sql stable security definer set search_path=public as
$$ select role from profiles where id = auth.uid() and is_active $$;
create function is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select coalesce(auth_role() = 'admin', false) $$;
create function has_perm(p text) returns boolean language sql stable security definer set search_path=public as
$$ select coalesce((select role='admin' or (role='accountant' and coalesce((permissions->>p)::boolean,false))
                    from profiles where id=auth.uid() and is_active), false) $$;
create function is_finance() returns boolean language sql stable security definer set search_path=public as
$$ select coalesce(auth_role() in ('admin','accountant'), false) $$;
create function current_teacher_id() returns uuid language sql stable security definer set search_path=public as
$$ select t.id from teachers t join profiles p on p.id=t.profile_id
   where p.id=auth.uid() and p.is_active and p.role='teacher' $$;
create function current_session_id() returns uuid language sql stable security definer set search_path=public as
$$ select id from academic_sessions where is_current $$;
create function today_local() returns date language sql stable security definer set search_path=public as
$$ select (now() at time zone (select timezone from school_settings where id=1))::date $$;

create function teacher_has_section(p_class uuid, p_section uuid) returns boolean
language sql stable security definer set search_path=public as
$$ select exists(select 1 from teacher_class_assignments a
     where a.teacher_id = current_teacher_id() and a.session_id = current_session_id()
       and a.class_id = p_class and (a.section_id is null or a.section_id = p_section)) $$;

create function teacher_has_student(p_student uuid) returns boolean
language sql stable security definer set search_path=public as
$$ select exists(select 1 from student_enrollments e
     where e.student_id=p_student and e.session_id=current_session_id() and e.status='active'
       and teacher_has_section(e.class_id, e.section_id)) $$;

create function next_number(p_key text) returns bigint language sql security definer set search_path=public as
$$ insert into counters(key,value) values (p_key,1)
   on conflict (key) do update set value = counters.value + 1 returning value $$;

create function make_code(p_prefix text) returns text language plpgsql security definer set search_path=public as $$
declare y text := to_char(today_local(),'YYYY');
begin return p_prefix || '-' || y || '-' || lpad(next_number(p_prefix||y)::text, 5, '0'); end $$;

-- ---------- audit ----------
create function write_audit(p_action text, p_type text, p_id text, p_details jsonb default '{}')
returns void language sql security definer set search_path=public as
$$ insert into audit_logs(user_id,user_role,user_name,action,entity_type,entity_id,details)
   select auth.uid(), p.role, p.full_name, p_action, p_type, p_id, coalesce(p_details,'{}')
   from (select 1) x left join profiles p on p.id = auth.uid() $$;

create function audit_row() returns trigger language plpgsql security definer set search_path=public as $$
declare o jsonb; n jsonb; d jsonb; rid text; act text;
begin
  if auth.uid() is null then return coalesce(new,old); end if;  -- service role actions are logged by the Edge Functions
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  rid := coalesce(n->>'id', o->>'id');
  act := tg_argv[0] || case tg_op when 'INSERT' then '.create' when 'UPDATE' then '.update' else '.delete' end;
  if tg_op='UPDATE' then
    select jsonb_object_agg(key, jsonb_build_object('from', o->key, 'to', value)) into d
      from jsonb_each(n) where key <> 'updated_at' and value is distinct from o->key;
    if d is null then return new; end if;
  else d := coalesce(n,o);
  end if;
  perform write_audit(act, tg_argv[0], rid, d);
  return coalesce(new,old);
end $$;

do $$ declare r record; begin
  for r in select * from (values
    ('students','student'),('classes','class'),('sections','section'),('academic_sessions','session'),
    ('teachers','teacher'),('accountants','accountant'),('profiles','user'),('school_settings','settings'),
    ('fee_structures','fee_structure'),('fee_components','fee_component'),('fee_discounts','discount'),
    ('payment_methods','payment_method'),('salary_structures','salary_structure'),
    ('teacher_class_assignments','assignment'),('student_enrollments','enrollment'),('subjects','subject')
  ) v(tbl, ent) loop
    execute format('create trigger trg_audit after insert or update or delete on %I for each row execute function audit_row(%L)', r.tbl, r.ent);
  end loop;
end $$;
-- attendance: only modifications are audited (spec), not first-time marking
create trigger trg_audit after update or delete on student_attendance for each row execute function audit_row('student_attendance');
create trigger trg_audit after update or delete on teacher_attendance for each row execute function audit_row('teacher_attendance');

create function block_audit_change() returns trigger language plpgsql as
$$ begin raise exception 'Audit records cannot be modified or deleted'; end $$;
create trigger audit_immutable before update or delete on audit_logs for each row execute function block_audit_change();
create trigger audit_no_truncate before truncate on audit_logs for each statement execute function block_audit_change();

-- Nobody can change a role through the API, including admins
create function guard_role() returns trigger language plpgsql as $$
begin
  if new.role <> old.role and current_user in ('authenticated','anon') then
    raise exception 'Roles cannot be changed';
  end if;
  return new;
end $$;
create trigger trg_guard_role before update on profiles for each row execute function guard_role();

create function log_login() returns void language plpgsql security definer set search_path=public as $$
begin
  if auth_role() is null then raise exception 'Not authorised'; end if;
  perform write_audit('auth.login','user',auth.uid()::text);
end $$;

create function log_receipt_event(p_txn uuid, p_event text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not is_finance() then raise exception 'Not authorised'; end if;
  if p_event not in ('generate','download','print') then raise exception 'Unknown event'; end if;
  perform write_audit('receipt.'||p_event,'fee_transaction',p_txn::text);
end $$;

-- ---------- fee dues ----------
create function cancel_unpaid_dues(p_student uuid, p_session uuid, p_from date) returns void
language sql security definer set search_path=public as
$$ update fee_dues set is_cancelled=true
   where student_id=p_student and session_id=p_session and period_month >= p_from
     and paid_amount=0 and charge_key not like 'extra:%' and charge_key <> 'late' and not is_cancelled $$;

create function ensure_dues(p_enrollment uuid) returns void language plpgsql security definer set search_path=public as $$
declare e student_enrollments; s academic_sessions; f fee_structures; c fee_components; d fee_discounts;
  start_m date; end_m date; m date; target date; disc numeric(12,2);
begin
  select * into e from student_enrollments where id=p_enrollment;
  if not found or not e.is_official or e.status <> 'active' then return; end if;
  if not exists(select 1 from students where id=e.student_id and status='active' and archived_at is null) then return; end if;
  select * into s from academic_sessions where id=e.session_id;
  select * into f from fee_structures where session_id=e.session_id and class_id=e.class_id;
  if not found then return; end if;
  if e.discount_id is not null then select * into d from fee_discounts where id=e.discount_id and is_active; end if;
  start_m := date_trunc('month', greatest(e.enrolled_on, s.start_date))::date;
  end_m := date_trunc('month', s.end_date)::date;
  for c in select * from fee_components where structure_id=f.id and amount > 0 loop
    if c.component_type='admission' and not e.is_new_admission then continue; end if;
    if c.component_type='transport' and not e.uses_transport then continue; end if;
    target := null;
    if c.frequency <> 'monthly' then
      select g::date into target from generate_series(start_m,end_m,interval '1 month') g
        where extract(month from g)=c.due_month order by g limit 1;
      target := coalesce(target, start_m);
    end if;
    disc := 0;
    if d.id is not null and (d.applies_to='all' or c.component_type='tuition') then
      disc := least(c.amount, case d.kind when 'percent' then round(c.amount*d.value/100,2) else d.value end);
    end if;
    for m in select g::date from generate_series(start_m,end_m,interval '1 month') g loop
      if target is not null and m <> target then continue; end if;
      insert into fee_dues(student_id,session_id,enrollment_id,period_month,charge_key,description,amount,discount,due_date)
      values (e.student_id,e.session_id,e.id,m,c.charge_key,c.name,c.amount,disc,m + (f.due_day-1))
      on conflict (student_id,session_id,period_month,charge_key) do update
        set amount=excluded.amount, discount=excluded.discount, due_date=excluded.due_date,
            description=excluded.description, enrollment_id=excluded.enrollment_id, is_cancelled=false
        where fee_dues.is_cancelled and fee_dues.paid_amount=0;
    end loop;
  end loop;
end $$;

create function apply_late_fees(p_student uuid default null) returns void
language sql security definer set search_path=public as
$$ insert into fee_dues(student_id,session_id,enrollment_id,period_month,charge_key,description,amount,due_date)
   select distinct on (d.student_id,d.session_id,d.period_month)
          d.student_id,d.session_id,d.enrollment_id,d.period_month,'late','Late payment charge',f.late_fee,d.due_date
   from fee_dues d
   join student_enrollments e on e.id=d.enrollment_id
   join fee_structures f on f.session_id=d.session_id and f.class_id=e.class_id
   where f.late_fee > 0 and d.charge_key='tuition' and not d.is_cancelled
     and d.paid_amount + d.discount < d.amount and d.due_date < today_local()
     and (p_student is null or d.student_id=p_student)
   on conflict (student_id,session_id,period_month,charge_key) do nothing $$;

create function enrollment_after_change() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='UPDATE' then
    if new.status in ('transferred','withdrawn') and old.status='active' then
      perform cancel_unpaid_dues(new.student_id,new.session_id,
        (date_trunc('month', coalesce(new.ended_on, today_local())) + interval '1 month')::date);
    elsif new.status='moved' and old.status='active' then
      perform cancel_unpaid_dues(new.student_id,new.session_id,date_trunc('month', today_local())::date);
    elsif new.status='active' and (new.uses_transport <> old.uses_transport or new.discount_id is distinct from old.discount_id) then
      perform cancel_unpaid_dues(new.student_id,new.session_id,date_trunc('month', today_local())::date);
    end if;
  end if;
  perform ensure_dues(new.id);
  return new;
end $$;
create trigger trg_enrollment_dues after insert or update on student_enrollments
for each row execute function enrollment_after_change();

create function check_capacity() returns trigger language plpgsql security definer set search_path=public as $$
declare cap int; used int;
begin
  if new.status <> 'active' then return new; end if;
  if tg_op='UPDATE' and old.status='active' and old.section_id=new.section_id then return new; end if;
  select capacity into cap from sections where id=new.section_id for update;
  select count(*) into used from student_enrollments
    where section_id=new.section_id and session_id=new.session_id and status='active' and id<>new.id;
  if cap is not null and used >= cap then raise exception 'This section is full (capacity %)', cap; end if;
  select capacity into cap from classes where id=new.class_id;
  select count(*) into used from student_enrollments
    where class_id=new.class_id and session_id=new.session_id and status='active' and id<>new.id;
  if cap is not null and used >= cap then raise exception 'This class is full (capacity %)', cap; end if;
  return new;
end $$;
create trigger trg_capacity before insert or update on student_enrollments for each row execute function check_capacity();

create function student_status_change() returns trigger language plpgsql security definer set search_path=public as $$
declare r record;
begin
  if new.status = old.status then return new; end if;
  if new.status in ('transferred','passed_out') then
    update student_enrollments set status = new.status::text::enrollment_status, ended_on=today_local()
      where student_id=new.id and status='active';
  elsif new.status='inactive' then
    for r in select session_id from student_enrollments where student_id=new.id and status='active' loop
      perform cancel_unpaid_dues(new.id, r.session_id, (date_trunc('month',today_local()) + interval '1 month')::date);
    end loop;
  else
    for r in select id from student_enrollments where student_id=new.id and status='active' loop
      perform ensure_dues(r.id);
    end loop;
  end if;
  return new;
end $$;
create trigger trg_student_status after update of status on students for each row execute function student_status_change();

create function apply_fee_structure(p_structure uuid, p_include_past boolean default false) returns int
language plpgsql security definer set search_path=public as $$
declare f fee_structures; e record; n int := 0;
begin
  if not is_admin() then raise exception 'Only an admin can apply fee structures'; end if;
  select * into f from fee_structures where id=p_structure;
  if not found then raise exception 'Fee structure not found'; end if;
  for e in select id, student_id from student_enrollments
           where session_id=f.session_id and class_id=f.class_id and status='active' loop
    perform cancel_unpaid_dues(e.student_id, f.session_id,
      case when p_include_past then date '1900-01-01' else date_trunc('month',today_local())::date end);
    perform ensure_dues(e.id); n := n+1;
  end loop;
  perform write_audit('fee_structure.apply','fee_structure',p_structure::text, jsonb_build_object('students',n,'include_past',p_include_past));
  return n;
end $$;

-- ---------- students ----------
create function admit_student(p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare sid uuid; adm text;
begin
  if not is_admin() then raise exception 'Only an admin can admit students'; end if;
  adm := coalesce(nullif(trim(p->>'admission_no'),''), make_code('ADM'));
  insert into students(student_code,admission_no,full_name,father_name,mother_name,date_of_birth,gender,mobile,
    guardian_contact,email,address,admission_date,created_by)
  values (make_code('STU'), adm, trim(p->>'full_name'), p->>'father_name', p->>'mother_name',
    nullif(p->>'date_of_birth','')::date, nullif(p->>'gender',''), p->>'mobile', p->>'guardian_contact',
    nullif(p->>'email',''), p->>'address', coalesce(nullif(p->>'admission_date','')::date, today_local()), auth.uid())
  returning id into sid;
  insert into student_enrollments(student_id,session_id,class_id,section_id,roll_no,enrolled_on,is_new_admission,uses_transport,discount_id)
  values (sid, (p->>'session_id')::uuid, (p->>'class_id')::uuid, (p->>'section_id')::uuid, nullif(p->>'roll_no','')::int,
    coalesce(nullif(p->>'admission_date','')::date, today_local()), coalesce((p->>'is_new_admission')::boolean,true),
    coalesce((p->>'uses_transport')::boolean,false), nullif(p->>'discount_id','')::uuid);
  return sid;
end $$;

-- Change class/section/options inside a session, preserving history
create function set_enrollment(p_student uuid, p_session uuid, p_class uuid, p_section uuid, p_roll int,
  p_transport boolean, p_discount uuid) returns void language plpgsql security definer set search_path=public as $$
declare e student_enrollments;
begin
  if not is_admin() then raise exception 'Only an admin can change enrollment'; end if;
  select * into e from student_enrollments where student_id=p_student and session_id=p_session and status='active' for update;
  if found and e.class_id=p_class and e.section_id=p_section then
    update student_enrollments set roll_no=p_roll, uses_transport=p_transport, discount_id=p_discount where id=e.id;
    return;
  end if;
  if found then
    update student_enrollments set status='moved', ended_on=today_local() where id=e.id;
  end if;
  insert into student_enrollments(student_id,session_id,class_id,section_id,roll_no,enrolled_on,is_new_admission,uses_transport,discount_id)
  values (p_student,p_session,p_class,p_section,p_roll, coalesce(e.enrolled_on, today_local()),
    coalesce(e.is_new_admission,false), p_transport, p_discount);
end $$;

create function remove_student(p_student uuid) returns text language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'Only an admin can delete students'; end if;
  if exists(select 1 from fee_transactions where student_id=p_student)
     or exists(select 1 from student_attendance where student_id=p_student)
     or (select count(*) from student_enrollments where student_id=p_student) > 1 then
    update students set archived_at=now(), status=case when status='active' then 'inactive' else status end where id=p_student;
    perform write_audit('student.archive','student',p_student::text);
    return 'archived';
  end if;
  delete from students where id=p_student;
  return 'deleted';
end $$;

create function promote_students(p_from_session uuid, p_students uuid[], p_action text,
  p_to_session uuid default null, p_to_class uuid default null, p_to_section uuid default null)
returns int language plpgsql security definer set search_path=public as $$
declare sid uuid; e student_enrollments; n int := 0;
begin
  if not is_admin() then raise exception 'Only an admin can promote students'; end if;
  if p_action not in ('promote','detain','pass_out') then raise exception 'Unknown action'; end if;
  if p_action <> 'pass_out' and (p_to_session is null or p_to_class is null or p_to_section is null or p_to_session=p_from_session) then
    raise exception 'Choose a different target session, class and section';
  end if;
  foreach sid in array p_students loop
    select * into e from student_enrollments
      where student_id=sid and session_id=p_from_session and status='active' and is_official for update;
    if not found then continue; end if;
    update student_enrollments set ended_on=today_local(),
      status = (case p_action when 'promote' then 'promoted' when 'detain' then 'detained' else 'passed_out' end)::enrollment_status
      where id=e.id;
    if p_action='pass_out' then
      update students set status='passed_out' where id=sid;
    else
      insert into student_enrollments(student_id,session_id,class_id,section_id,enrolled_on,uses_transport,discount_id)
      values (sid,p_to_session,p_to_class,p_to_section,
        (select start_date from academic_sessions where id=p_to_session), e.uses_transport, e.discount_id);
    end if;
    n := n+1;
  end loop;
  perform write_audit('session.'||p_action,'session',p_from_session::text, jsonb_build_object('students',n));
  return n;
end $$;

create function complete_class(p_class uuid, p_session uuid) returns int language plpgsql security definer set search_path=public as $$
declare ids uuid[]; n int := 0;
begin
  if not is_admin() then raise exception 'Only an admin can complete a class'; end if;
  select coalesce(array_agg(student_id),'{}') into ids from student_enrollments
    where class_id=p_class and session_id=p_session and status='active' and is_official;
  n := promote_students(p_session, ids, 'pass_out');
  update classes set status='completed' where id=p_class;
  return n;
end $$;

create function set_current_session(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'Only an admin can change the current session'; end if;
  update academic_sessions set is_current=false where is_current and id<>p_id;
  update academic_sessions set is_current=true where id=p_id;
end $$;

-- ---------- fee collection ----------
create function fee_ledger(p_student uuid) returns table(
  due_id uuid, session_id uuid, session_name text, period_month date, description text, charge_key text,
  amount numeric, discount numeric, paid_amount numeric, balance numeric, due_date date, status text)
language plpgsql security definer set search_path=public as $$
#variable_conflict use_column
declare r record;
begin
  if not is_finance() then raise exception 'Not authorised'; end if;
  for r in select id from student_enrollments where student_id=p_student and status='active' loop
    perform ensure_dues(r.id);
  end loop;
  perform apply_late_fees(p_student);
  return query
    select d.id, d.session_id, s.name, d.period_month, d.description, d.charge_key, d.amount, d.discount, d.paid_amount,
      d.amount-d.discount-d.paid_amount, d.due_date,
      case when d.amount-d.discount-d.paid_amount = 0 then 'paid'
           when d.paid_amount > 0 then 'partial'
           when d.due_date < today_local() then 'overdue' else 'upcoming' end
    from fee_dues d join academic_sessions s on s.id=d.session_id
    where d.student_id=p_student and not d.is_cancelled
    order by s.start_date, d.period_month, d.description;
end $$;

create function collect_fee(p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare
  v_student uuid := (p->>'student_id')::uuid; v_session uuid := (p->>'session_id')::uuid;
  v_key uuid := nullif(p->>'idempotency_key','')::uuid;
  cfg school_settings; me profiles; stu students; pm payment_methods; ses academic_sessions; enr record;
  it jsonb; d fee_dues; amt numeric(12,2); disc numeric(12,2); bal numeric(12,2);
  v_total numeric(12,2) := 0; v_disc numeric(12,2) := 0; v_extra numeric(12,2) := 0; v_txn uuid; v_due uuid;
begin
  if not has_perm('collect_fees') then raise exception 'You are not allowed to collect fees'; end if;
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext(v_key::text));
    select id into v_txn from fee_transactions where idempotency_key=v_key;
    if found then return v_txn; end if;
  end if;
  select * into cfg from school_settings where id=1;
  select * into me from profiles where id=auth.uid();
  select * into stu from students where id=v_student;
  if not found then raise exception 'Student not found'; end if;
  select * into ses from academic_sessions where id=v_session;
  if not found then raise exception 'Session not found'; end if;
  select * into pm from payment_methods where id=(p->>'method_id')::uuid and is_active;
  if not found then raise exception 'Choose a valid payment method'; end if;
  if pm.requires_reference and coalesce(trim(p->>'reference_no'),'')='' then
    raise exception '% payments need a reference number', pm.name; end if;
  select e.class_id, e.section_id, c.name as class_name, x.name as section_name into enr
    from student_enrollments e join classes c on c.id=e.class_id join sections x on x.id=e.section_id
    where e.student_id=v_student and e.session_id=v_session and e.is_official
    order by (e.status='active') desc, e.created_at desc limit 1;
  if not found then raise exception 'Student has no enrollment in this session'; end if;
  if jsonb_array_length(coalesce(p->'items','[]')) + jsonb_array_length(coalesce(p->'extras','[]')) = 0 then
    raise exception 'Select at least one fee to pay'; end if;

  insert into fee_transactions(txn_no,receipt_no,student_id,session_id,class_id,section_id,student_name,admission_no,
    class_name,section_name,session_name,payment_method_id,method_name,reference_no,total_amount,remarks,
    collected_by,collected_by_name,paid_on,idempotency_key)
  values (make_code('TXN'), make_code('RCP'), v_student, v_session, enr.class_id, enr.section_id, stu.full_name, stu.admission_no,
    enr.class_name, enr.section_name, ses.name, pm.id, pm.name, nullif(trim(p->>'reference_no'),''), 0, p->>'remarks',
    me.id, me.full_name, today_local(), v_key)
  returning id into v_txn;

  for it in select * from jsonb_array_elements(coalesce(p->'items','[]')) loop
    amt := round(coalesce((it->>'amount')::numeric,0),2); disc := round(coalesce((it->>'discount')::numeric,0),2);
    select * into d from fee_dues where id=(it->>'due_id')::uuid and student_id=v_student and session_id=v_session
      and not is_cancelled for update;
    if not found then raise exception 'A selected fee is no longer available. Refresh and try again'; end if;
    bal := d.amount - d.discount - d.paid_amount;
    if bal <= 0 then raise exception '% for % is already paid', d.description, to_char(d.period_month,'Mon YYYY'); end if;
    if amt < 0 or disc < 0 or amt+disc <= 0 or amt+disc > bal then
      raise exception 'Invalid amount for % (%)', d.description, to_char(d.period_month,'Mon YYYY'); end if;
    if not cfg.allow_partial_payment and amt+disc <> bal then raise exception 'Partial payments are disabled'; end if;
    update fee_dues set paid_amount=paid_amount+amt, discount=discount+disc where id=d.id;
    insert into fee_payment_allocations(transaction_id,due_id,period_month,description,amount,discount)
      values (v_txn,d.id,d.period_month,d.description,amt,disc);
    v_total := v_total+amt; v_disc := v_disc+disc;
  end loop;

  for it in select * from jsonb_array_elements(coalesce(p->'extras','[]')) loop
    if not has_perm('add_charges') then raise exception 'You are not allowed to add charges'; end if;
    amt := round((it->>'amount')::numeric,2);
    if amt is null or amt <= 0 or coalesce(trim(it->>'name'),'')='' then raise exception 'Each extra charge needs a name and amount'; end if;
    insert into fee_dues(student_id,session_id,period_month,charge_key,description,amount,paid_amount,due_date)
      values (v_student,v_session,date_trunc('month',today_local())::date,'extra:'||gen_random_uuid(),trim(it->>'name'),amt,amt,today_local())
      returning id into v_due;
    insert into fee_payment_allocations(transaction_id,due_id,period_month,description,amount)
      values (v_txn,v_due,date_trunc('month',today_local())::date,trim(it->>'name'),amt);
    v_total := v_total+amt; v_extra := v_extra+amt;
  end loop;

  if v_disc > 0 then
    if not has_perm('apply_discount') then raise exception 'You are not allowed to give discounts'; end if;
    if me.role <> 'admin' and v_disc > (v_total - v_extra + v_disc) * cfg.max_discount_percent / 100 then
      raise exception 'Discount exceeds the % %% limit', cfg.max_discount_percent; end if;
  end if;
  update fee_transactions set total_amount=v_total, discount_amount=v_disc, additional_amount=v_extra where id=v_txn;
  perform write_audit('fee.collect','fee_transaction',v_txn::text,
    jsonb_build_object('student',stu.full_name,'total',v_total,'discount',v_disc,'extra',v_extra));
  return v_txn;
end $$;

create function refund_fee(p_txn uuid, p_items jsonb, p_reason text) returns uuid
language plpgsql security definer set search_path=public as $$
declare o fee_transactions; me profiles; it jsonb; a fee_payment_allocations; amt numeric(12,2); done numeric(12,2);
  v_new uuid; v_total numeric(12,2):=0;
begin
  if not has_perm('refund') then raise exception 'You are not allowed to issue refunds'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'A reason is required'; end if;
  select * into o from fee_transactions where id=p_txn for update;
  if not found or o.type<>'payment' or o.status not in ('completed','partially_refunded') then
    raise exception 'This transaction cannot be refunded'; end if;
  select * into me from profiles where id=auth.uid();
  insert into fee_transactions(txn_no,receipt_no,type,original_id,student_id,session_id,class_id,section_id,student_name,
    admission_no,class_name,section_name,session_name,payment_method_id,method_name,total_amount,remarks,collected_by,collected_by_name,paid_on)
  values (make_code('TXN'),make_code('RFD'),'refund',o.id,o.student_id,o.session_id,o.class_id,o.section_id,o.student_name,
    o.admission_no,o.class_name,o.section_name,o.session_name,o.payment_method_id,o.method_name,0,p_reason,me.id,me.full_name,today_local())
  returning id into v_new;
  for it in select * from jsonb_array_elements(p_items) loop
    amt := round((it->>'amount')::numeric,2);
    if coalesce(amt,0)=0 then continue; end if;
    select * into a from fee_payment_allocations where id=(it->>'allocation_id')::uuid and transaction_id=o.id;
    if not found then raise exception 'Invalid refund line'; end if;
    select coalesce(-sum(amount),0) into done from fee_payment_allocations where source_allocation_id=a.id;
    if amt < 0 or amt > a.amount-done then raise exception 'Refund exceeds the refundable amount for %', a.description; end if;
    update fee_dues set paid_amount=paid_amount-amt where id=a.due_id;
    insert into fee_payment_allocations(transaction_id,due_id,source_allocation_id,period_month,description,amount)
      values (v_new,a.due_id,a.id,a.period_month,a.description,-amt);
    v_total := v_total+amt;
  end loop;
  if v_total<=0 then raise exception 'Enter an amount to refund'; end if;
  update fee_transactions set total_amount=-v_total where id=v_new;
  update fee_transactions set status = case when
    (select sum(total_amount) from fee_transactions where original_id=o.id) + o.total_amount = 0
    then 'refunded'::txn_status else 'partially_refunded'::txn_status end where id=o.id;
  perform write_audit('fee.refund','fee_transaction',o.id::text, jsonb_build_object('amount',v_total,'reason',p_reason));
  return v_new;
end $$;

-- Correction of a wrong entry: reverse the whole receipt, then collect again
create function void_fee(p_txn uuid, p_reason text) returns uuid language plpgsql security definer set search_path=public as $$
declare o fee_transactions; me profiles; a fee_payment_allocations; v_new uuid;
begin
  if not is_admin() then raise exception 'Only an admin can void a receipt'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'A reason is required'; end if;
  select * into o from fee_transactions where id=p_txn for update;
  if not found or o.type<>'payment' or o.status<>'completed' then raise exception 'Only an untouched payment can be voided'; end if;
  select * into me from profiles where id=auth.uid();
  insert into fee_transactions(txn_no,receipt_no,type,original_id,student_id,session_id,class_id,section_id,student_name,
    admission_no,class_name,section_name,session_name,payment_method_id,method_name,total_amount,discount_amount,additional_amount,
    remarks,collected_by,collected_by_name,paid_on)
  values (make_code('TXN'),make_code('REV'),'reversal',o.id,o.student_id,o.session_id,o.class_id,o.section_id,o.student_name,
    o.admission_no,o.class_name,o.section_name,o.session_name,o.payment_method_id,o.method_name,-o.total_amount,-o.discount_amount,
    -o.additional_amount,p_reason,me.id,me.full_name,today_local())
  returning id into v_new;
  for a in select * from fee_payment_allocations where transaction_id=o.id loop
    update fee_dues set paid_amount=paid_amount-a.amount, discount=discount-a.discount,
      is_cancelled = (charge_key like 'extra:%') where id=a.due_id;
    insert into fee_payment_allocations(transaction_id,due_id,source_allocation_id,period_month,description,amount,discount)
      values (v_new,a.due_id,a.id,a.period_month,a.description,-a.amount,-a.discount);
  end loop;
  update fee_transactions set status='voided' where id=o.id;
  perform write_audit('fee.void','fee_transaction',o.id::text, jsonb_build_object('reason',p_reason,'amount',o.total_amount));
  return v_new;
end $$;

create function correct_fee_details(p_txn uuid, p_method uuid, p_reference text, p_reason text) returns void
language plpgsql security definer set search_path=public as $$
declare o fee_transactions; pm payment_methods;
begin
  if not is_admin() then raise exception 'Only an admin can correct a receipt'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'A reason is required'; end if;
  select * into o from fee_transactions where id=p_txn and type='payment' for update;
  if not found then raise exception 'Payment not found'; end if;
  select * into pm from payment_methods where id=p_method;
  if not found then raise exception 'Payment method not found'; end if;
  update fee_transactions set payment_method_id=pm.id, method_name=pm.name, reference_no=nullif(trim(p_reference),'') where id=o.id;
  perform write_audit('fee.correct','fee_transaction',o.id::text, jsonb_build_object('reason',p_reason,
    'from',jsonb_build_object('method',o.method_name,'reference',o.reference_no),
    'to',jsonb_build_object('method',pm.name,'reference',p_reference)));
end $$;

create function search_fee_students(p_query text default '', p_class uuid default null)
returns table(id uuid, student_code text, admission_no text, full_name text, father_name text, guardian_contact text,
  status student_status, class_name text, section_name text, roll_no int)
language plpgsql stable security definer set search_path=public as $$
begin
  if not is_finance() then raise exception 'Not authorised'; end if;
  return query
  select s.id,s.student_code,s.admission_no,s.full_name,s.father_name,s.guardian_contact,s.status,c.name,x.name,e.roll_no
  from students s
  left join lateral (select * from student_enrollments e where e.student_id=s.id and e.is_official
     order by (e.session_id=current_session_id()) desc nulls last, (e.status='active') desc, e.created_at desc limit 1) e on true
  left join classes c on c.id=e.class_id left join sections x on x.id=e.section_id
  where (p_class is null or e.class_id=p_class)
    and (coalesce(p_query,'')='' or s.full_name ilike '%'||p_query||'%' or s.student_code ilike '%'||p_query||'%'
         or s.admission_no ilike '%'||p_query||'%' or c.name ilike '%'||p_query||'%')
    and (e.id is not null)
  order by s.full_name limit 50;
end $$;

create function fee_defaulters(p_session uuid default null, p_class uuid default null, p_section uuid default null,
  p_month date default null, p_status text default null)
returns table(student_id uuid, student_code text, admission_no text, full_name text, guardian_contact text,
  class_name text, section_name text, session_name text, pending_months date[], pending_amount numeric,
  last_payment date, status text)
language plpgsql security definer set search_path=public as $$
#variable_conflict use_column
begin
  if not is_finance() then raise exception 'Not authorised'; end if;
  perform apply_late_fees(null);
  return query
  with pend as (
    select d.student_id, d.session_id, array_agg(distinct d.period_month order by d.period_month) as months,
      sum(d.amount-d.discount-d.paid_amount) as amt, sum(d.paid_amount) as paid
    from fee_dues d
    where not d.is_cancelled and d.paid_amount+d.discount < d.amount and d.due_date < today_local()
      and (p_session is null or d.session_id=p_session)
      and (p_month is null or d.period_month=date_trunc('month',p_month)::date)
    group by d.student_id, d.session_id)
  select s.id,s.student_code,s.admission_no,s.full_name,s.guardian_contact,c.name,x.name,a.name,p.months,p.amt,
    (select max(t.paid_on) from fee_transactions t where t.student_id=s.id and t.type='payment' and t.status<>'voided'),
    case when p.paid>0 then 'partial' else 'unpaid' end
  from pend p join students s on s.id=p.student_id join academic_sessions a on a.id=p.session_id
  join lateral (select * from student_enrollments e where e.student_id=p.student_id and e.session_id=p.session_id and e.is_official
     order by (e.status='active') desc, e.created_at desc limit 1) e on true
  join classes c on c.id=e.class_id join sections x on x.id=e.section_id
  where (p_class is null or e.class_id=p_class) and (p_section is null or e.section_id=p_section)
    and (p_status is null or p_status = case when p.paid>0 then 'partial' else 'unpaid' end)
  order by p.amt desc, s.full_name;
end $$;

-- ---------- salary ----------
create function generate_salary_records(p_month date) returns int language plpgsql security definer set search_path=public as $$
declare m date := date_trunc('month',p_month)::date; n int;
begin
  if not has_perm('process_salary') then raise exception 'Not authorised'; end if;
  if m > date_trunc('month',today_local()) then raise exception 'Cannot generate salary for a future month'; end if;
  insert into salary_records(teacher_id,teacher_code,teacher_name,salary_month,base_salary)
  select t.id,t.teacher_code,p.full_name,m,s.monthly_salary
  from teachers t join profiles p on p.id=t.profile_id
  join lateral (select monthly_salary from salary_structures where teacher_id=t.id and effective_from<=m
                order by effective_from desc limit 1) s on true
  where t.joining_date < (m + interval '1 month') and coalesce(t.leaving_date, m) >= m and s.monthly_salary>0
  on conflict (teacher_id,salary_month) do nothing;
  get diagnostics n = row_count;
  if n>0 then perform write_audit('salary.generate','salary',m::text, jsonb_build_object('records',n)); end if;
  return n;
end $$;

create function add_salary_adjustment(p_record uuid, p_kind text, p_amount numeric, p_reason text) returns void
language plpgsql security definer set search_path=public as $$
declare r salary_records;
begin
  if not is_admin() then raise exception 'Only an admin can add bonuses or deductions'; end if;
  if coalesce(trim(p_reason),'')='' or coalesce(p_amount,0)<=0 then raise exception 'Amount and reason are required'; end if;
  select * into r from salary_records where id=p_record for update;
  if not found then raise exception 'Salary record not found'; end if;
  if p_kind='deduction' and r.net_payable - p_amount < r.amount_paid then
    raise exception 'Deduction would reduce net salary below the amount already paid'; end if;
  insert into salary_adjustments(record_id,kind,amount,reason,created_by) values (p_record,p_kind,p_amount,p_reason,auth.uid());
  update salary_records set
    bonus = bonus + case when p_kind='bonus' then p_amount else 0 end,
    deduction = deduction + case when p_kind='deduction' then p_amount else 0 end where id=p_record;
  update salary_records set status = case when amount_paid >= net_payable and amount_paid>0 then 'paid'::salary_status
    when amount_paid>0 then 'partially_paid'::salary_status else 'pending'::salary_status end where id=p_record;
  perform write_audit('salary.adjust','salary',p_record::text, jsonb_build_object('kind',p_kind,'amount',p_amount,'reason',p_reason));
end $$;

create function process_salary_payment(p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare r salary_records; pm payment_methods; me profiles; v_id uuid; amt numeric(12,2) := round((p->>'amount')::numeric,2);
  v_key uuid := nullif(p->>'idempotency_key','')::uuid; v_date date := coalesce(nullif(p->>'payment_date','')::date, today_local());
begin
  if not has_perm('process_salary') then raise exception 'You are not allowed to process salaries'; end if;
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtext(v_key::text));
    select id into v_id from salary_payments where idempotency_key=v_key;
    if found then return v_id; end if;
  end if;
  select * into r from salary_records where id=(p->>'record_id')::uuid for update;
  if not found then raise exception 'Salary record not found'; end if;
  select * into pm from payment_methods where id=(p->>'method_id')::uuid and is_active;
  if not found then raise exception 'Choose a valid payment method'; end if;
  if pm.requires_reference and coalesce(trim(p->>'reference_no'),'')='' then raise exception '% payments need a reference number', pm.name; end if;
  if amt is null or amt<=0 or amt > r.net_payable - r.amount_paid then raise exception 'Amount must be between 0 and the outstanding salary'; end if;
  if v_date > today_local() then raise exception 'Payment date cannot be in the future'; end if;
  select * into me from profiles where id=auth.uid();
  insert into salary_payments(record_id,teacher_id,payment_no,amount,payment_date,payment_method_id,method_name,reference_no,
    processed_by,processed_by_name,idempotency_key)
  values (r.id,r.teacher_id,make_code('SAL'),amt,v_date,pm.id,pm.name,nullif(trim(p->>'reference_no'),''),me.id,me.full_name,v_key)
  returning id into v_id;
  update salary_records set amount_paid=amount_paid+amt, last_payment_date=v_date,
    status = case when amount_paid+amt >= net_payable then 'paid'::salary_status else 'partially_paid'::salary_status end where id=r.id;
  perform write_audit('salary.pay','salary',r.id::text, jsonb_build_object('teacher',r.teacher_name,'amount',amt,'month',r.salary_month));
  return v_id;
end $$;

-- ---------- attendance ----------
create function save_student_attendance(p_section uuid, p_date date, p_entries jsonb) returns int
language plpgsql security definer set search_path=public as $$
declare ses academic_sessions; it jsonb; e student_enrollments; n int:=0;
begin
  if not is_admin() then raise exception 'Only an admin can mark attendance'; end if;
  if p_date > today_local() then raise exception 'Attendance cannot be marked for a future date'; end if;
  select * into ses from academic_sessions where p_date between start_date and end_date order by is_current desc limit 1;
  if not found then raise exception 'No academic session covers this date'; end if;
  for it in select * from jsonb_array_elements(p_entries) loop
    select * into e from student_enrollments where student_id=(it->>'student_id')::uuid and section_id=p_section
      and session_id=ses.id and is_official order by (status='active') desc limit 1;
    if not found then raise exception 'A student is not enrolled in this section'; end if;
    insert into student_attendance(student_id,session_id,class_id,section_id,date,status,remarks,marked_by)
    values (e.student_id,ses.id,e.class_id,p_section,p_date,(it->>'status')::attendance_status,it->>'remarks',auth.uid())
    on conflict (student_id,date) do update set status=excluded.status, remarks=excluded.remarks, marked_by=excluded.marked_by
      where (student_attendance.status, coalesce(student_attendance.remarks,'')) is distinct from (excluded.status, coalesce(excluded.remarks,''));
    n := n+1;
  end loop;
  return n;
end $$;

create function save_teacher_attendance(p_date date, p_entries jsonb) returns int
language plpgsql security definer set search_path=public as $$
declare it jsonb; n int:=0;
begin
  if not is_admin() then raise exception 'Only an admin can mark attendance'; end if;
  if p_date > today_local() then raise exception 'Attendance cannot be marked for a future date'; end if;
  for it in select * from jsonb_array_elements(p_entries) loop
    insert into teacher_attendance(teacher_id,date,status,remarks,marked_by)
    values ((it->>'teacher_id')::uuid,p_date,(it->>'status')::attendance_status,it->>'remarks',auth.uid())
    on conflict (teacher_id,date) do update set status=excluded.status, remarks=excluded.remarks, marked_by=excluded.marked_by
      where (teacher_attendance.status, coalesce(teacher_attendance.remarks,'')) is distinct from (excluded.status, coalesce(excluded.remarks,''));
    n := n+1;
  end loop;
  return n;
end $$;

-- ---------- teacher portal (teachers never read the students table directly) ----------
create function school_info() returns jsonb language sql stable security definer set search_path=public as
$$ select jsonb_build_object('school_name',school_name,'address',address,'phone',phone,'email',email,'logo_path',logo_path,
     'teacher_can_view_salary',teacher_can_view_salary,'teacher_can_view_contacts',teacher_can_view_contacts,
     'teacher_editable_fields',teacher_editable_fields)
   from school_settings where id=1 and auth_role() is not null $$;

create function teacher_my_classes() returns table(class_id uuid, class_name text, section_id uuid, section_name text,
  subjects text, is_class_teacher boolean, student_count bigint)
language sql stable security definer set search_path=public as
$$ select c.id,c.name,x.id,x.name, string_agg(distinct s.name, ', '), bool_or(a.is_class_teacher),
     (select count(*) from student_enrollments e where e.section_id=x.id and e.session_id=current_session_id()
        and e.status='active' and e.removed_at is null)
   from teacher_class_assignments a
   join classes c on c.id=a.class_id
   join sections x on x.class_id=c.id and (a.section_id is null or x.id=a.section_id)
   left join subjects s on s.id=a.subject_id
   where a.teacher_id=current_teacher_id() and a.session_id=current_session_id()
   group by c.id,c.name,c.sort_order,x.id,x.name order by c.sort_order,x.name $$;

create function teacher_students() returns table(id uuid, student_code text, admission_no text, full_name text, father_name text,
  mother_name text, date_of_birth date, gender text, mobile text, guardian_contact text, email text, address text,
  photo_path text, class_id uuid, class_name text, section_id uuid, section_name text, roll_no int,
  is_official boolean, removed_at timestamptz, added_on timestamptz)
language sql stable security definer set search_path=public as
$$ select s.id,s.student_code,s.admission_no,s.full_name,s.father_name,s.mother_name,s.date_of_birth,s.gender,
     case when g.teacher_can_view_contacts then s.mobile end,
     case when g.teacher_can_view_contacts then s.guardian_contact end,
     case when g.teacher_can_view_contacts then s.email end,
     case when g.teacher_can_view_contacts then s.address end,
     s.photo_path,c.id,c.name,x.id,x.name,e.roll_no,e.is_official,e.removed_at,e.created_at
   from student_enrollments e join students s on s.id=e.student_id join classes c on c.id=e.class_id
   join sections x on x.id=e.section_id cross join school_settings g
   where g.id=1 and e.session_id=current_session_id() and e.status='active' and s.archived_at is null
     and teacher_has_section(e.class_id,e.section_id)
   order by c.sort_order,x.name,e.roll_no nulls last,s.full_name $$;

create function teacher_update_student(p_student uuid, p jsonb) returns void
language plpgsql security definer set search_path=public as $$
declare allowed text[]; k text;
begin
  if not teacher_has_student(p_student) then raise exception 'This student is not in your class'; end if;
  select teacher_editable_fields into allowed from school_settings where id=1;
  for k in select jsonb_object_keys(p) loop
    if not (k = any(allowed)) or k not in ('mobile','guardian_contact','email','address') then
      raise exception 'You are not allowed to change %', k; end if;
  end loop;
  update students set
    mobile = case when p ? 'mobile' then p->>'mobile' else mobile end,
    guardian_contact = case when p ? 'guardian_contact' then p->>'guardian_contact' else guardian_contact end,
    email = case when p ? 'email' then nullif(p->>'email','') else email end,
    address = case when p ? 'address' then p->>'address' else address end
  where id=p_student;
end $$;

create function teacher_add_student(p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare sid uuid; v_class uuid := (p->>'class_id')::uuid; v_section uuid := (p->>'section_id')::uuid;
begin
  if not teacher_has_section(v_class,v_section) then raise exception 'You are not assigned to this class'; end if;
  insert into students(student_code,admission_no,full_name,father_name,mother_name,date_of_birth,gender,guardian_contact,address,admission_date,created_by)
  values (make_code('STU'),make_code('ADM'),trim(p->>'full_name'),p->>'father_name',p->>'mother_name',
    nullif(p->>'date_of_birth','')::date,nullif(p->>'gender',''),p->>'guardian_contact',p->>'address',today_local(),auth.uid())
  returning id into sid;
  insert into student_enrollments(student_id,session_id,class_id,section_id,is_official,is_new_admission,enrolled_on)
  values (sid,current_session_id(),v_class,v_section,false,true,today_local());
  perform write_audit('student.teacher_add','student',sid::text, jsonb_build_object('name',p->>'full_name'));
  return sid;
end $$;

create function teacher_set_removed(p_student uuid, p_removed boolean, p_reason text default null) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not teacher_has_student(p_student) then raise exception 'This student is not in your class'; end if;
  if p_removed and coalesce(trim(p_reason),'')='' then raise exception 'A reason is required'; end if;
  update student_enrollments set removed_at = case when p_removed then now() end,
    removed_by = case when p_removed then auth.uid() end, removal_reason = case when p_removed then p_reason end
  where student_id=p_student and session_id=current_session_id() and status='active';
  perform write_audit(case when p_removed then 'student.removed_from_class' else 'student.restored_to_class' end,
    'student',p_student::text, jsonb_build_object('reason',p_reason));
end $$;

-- Admin decides on teacher additions and removals
create function review_class_request(p_enrollment uuid, p_approve boolean) returns void
language plpgsql security definer set search_path=public as $$
declare e student_enrollments;
begin
  if not is_admin() then raise exception 'Only an admin can review class requests'; end if;
  select * into e from student_enrollments where id=p_enrollment and status='active' for update;
  if not found then raise exception 'Request not found'; end if;
  if not e.is_official then
    if p_approve then update student_enrollments set is_official=true, removed_at=null, removed_by=null, removal_reason=null where id=e.id;
    else delete from students where id=e.student_id; end if;
  elsif e.removed_at is not null then
    if p_approve then update student_enrollments set status='withdrawn', ended_on=today_local() where id=e.id;
    else update student_enrollments set removed_at=null, removed_by=null, removal_reason=null where id=e.id; end if;
  else raise exception 'Nothing to review';
  end if;
  perform write_audit('class_request.'||case when p_approve then 'approve' else 'reject' end,'enrollment',p_enrollment::text);
end $$;

-- ---------- dashboards (all figures computed from records) ----------
create function finance_summary() returns jsonb language plpgsql security definer set search_path=public as $$
declare t date := today_local(); m date := date_trunc('month',today_local())::date; r jsonb;
begin
  if not is_finance() then raise exception 'Not authorised'; end if;
  perform apply_late_fees(null);
  select jsonb_build_object(
    'total_collected', coalesce((select sum(total_amount) from fee_transactions),0),
    'today_collection', coalesce((select sum(total_amount) from fee_transactions where paid_on=t),0),
    'month_collection', coalesce((select sum(total_amount) from fee_transactions where paid_on>=m),0),
    'pending_amount', coalesce((select sum(amount-discount-paid_amount) from fee_dues where not is_cancelled and due_date<t),0),
    'defaulters', (select count(distinct student_id) from fee_dues where not is_cancelled and due_date<t and paid_amount+discount<amount),
    'month_salary_paid', coalesce((select sum(amount) from salary_payments where payment_date>=m),0),
    'salary_pending', coalesce((select sum(net_payable-amount_paid) from salary_records),0),
    'fee_series', (select jsonb_agg(jsonb_build_object('month',g::date,'amount',coalesce((select sum(total_amount) from fee_transactions
        where date_trunc('month',paid_on)=g),0)) order by g) from generate_series(m - interval '11 months', m, interval '1 month') g),
    'salary_series', (select jsonb_agg(jsonb_build_object('month',g::date,'amount',coalesce((select sum(amount) from salary_payments
        where date_trunc('month',payment_date)=g),0)) order by g) from generate_series(m - interval '11 months', m, interval '1 month') g),
    'recent_transactions', coalesce((select jsonb_agg(x) from (select id,receipt_no,student_name,class_name,total_amount,paid_on,type,method_name
        from fee_transactions order by paid_at desc limit 6) x),'[]')
  ) into r;
  return r;
end $$;

create function admin_dashboard() returns jsonb language plpgsql security definer set search_path=public as $$
declare t date := today_local(); r jsonb;
begin
  if not is_admin() then raise exception 'Not authorised'; end if;
  select finance_summary() || jsonb_build_object(
    'students', (select count(*) from students where archived_at is null),
    'active_students', (select count(*) from students where archived_at is null and status='active'),
    'teachers', (select count(*) from teachers),
    'active_teachers', (select count(*) from teachers te join profiles p on p.id=te.profile_id where p.is_active),
    'classes', (select count(*) from classes where status='active'),
    'student_attendance_today', (select jsonb_build_object('marked',count(*),'present',count(*) filter (where status='present'),
        'half_day',count(*) filter (where status='half_day')) from student_attendance where date=t),
    'teacher_attendance_today', (select jsonb_build_object('marked',count(*),'present',count(*) filter (where status='present'),
        'half_day',count(*) filter (where status='half_day')) from teacher_attendance where date=t),
    'attendance_series', (select jsonb_agg(jsonb_build_object('date',g::date,
        'percent',(select round(100.0*sum(case status when 'present' then 1 when 'half_day' then 0.5 else 0 end)/nullif(count(*),0),1)
                   from student_attendance where date=g::date)) order by g) from generate_series(t-13, t, interval '1 day') g),
    'recent_admissions', coalesce((select jsonb_agg(x) from (select id,full_name,admission_no,admission_date from students
        where archived_at is null order by created_at desc limit 6) x),'[]'),
    'class_requests', (select count(*) from student_enrollments where status='active' and (not is_official or removed_at is not null)),
    'pending_alerts', coalesce((select jsonb_agg(x) from (select student_id,full_name,class_name,pending_amount
        from fee_defaulters() limit 6) x),'[]')
  ) into r;
  return r;
end $$;
