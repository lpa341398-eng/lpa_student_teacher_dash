-- Behaviour and permission tests. Run against a throwaway database after the stub + migrations.
\set ON_ERROR_STOP on
create function t_ok(c boolean, label text) returns void language plpgsql as
$$ begin if c is not true then raise exception 'FAIL: %', label; end if; raise notice 'PASS: %', label; end $$;
create function t_fails(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'PASS: % (%)', label, sqlerrm; return; end;
  raise exception 'FAIL (statement succeeded): %', label;
end $$;
create function t_as(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
grant execute on function t_ok(boolean,text), t_fails(text,text), t_as(text) to authenticated, anon;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a','admin@x.in'),
 ('00000000-0000-0000-0000-00000000000b','acc@x.in'),('00000000-0000-0000-0000-00000000000c','t@x.in');
insert into profiles(id,role,full_name,email,permissions) values
 ('00000000-0000-0000-0000-00000000000a','admin','Admin','admin@x.in','{}'),
 ('00000000-0000-0000-0000-00000000000b','accountant','Acc','acc@x.in','{"collect_fees":true,"process_salary":true,"apply_discount":true}'),
 ('00000000-0000-0000-0000-00000000000c','teacher','Tea','t@x.in','{}');
insert into teachers(id,profile_id,teacher_code,joining_date) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c','TCH-1','2025-04-01');

set role authenticated;
select t_as('00000000-0000-0000-0000-00000000000a');
insert into academic_sessions(id,name,start_date,end_date) values
 ('20000000-0000-0000-0000-000000000001','S1', date_trunc('month', today_local())::date - interval '5 months',
   (date_trunc('month', today_local()) + interval '7 months' - interval '1 day')::date);
select set_current_session('20000000-0000-0000-0000-000000000001');
insert into classes(id,name) values ('30000000-0000-0000-0000-000000000005','Class 5'),('30000000-0000-0000-0000-000000000006','Class 6');
insert into sections(id,class_id,name) values ('40000000-0000-0000-0000-000000000005','30000000-0000-0000-0000-000000000005','A'),
 ('40000000-0000-0000-0000-000000000006','30000000-0000-0000-0000-000000000006','A');
insert into fee_structures(id,session_id,class_id) values ('50000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000005');
insert into fee_components(structure_id,name,component_type,frequency,amount,charge_key) values
 ('50000000-0000-0000-0000-000000000005','Tuition Fee','tuition','monthly',2000,'tuition');
insert into teacher_class_assignments(teacher_id,session_id,class_id,section_id) values
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000005','40000000-0000-0000-0000-000000000005');
create temp table ids(k text primary key, v uuid);
insert into ids values ('rahul', admit_student(jsonb_build_object('full_name','Rahul Sharma','session_id','20000000-0000-0000-0000-000000000001',
  'class_id','30000000-0000-0000-0000-000000000005','section_id','40000000-0000-0000-0000-000000000005',
  'admission_date',(select start_date from academic_sessions))));
insert into ids values ('other', admit_student(jsonb_build_object('full_name','Other Child','session_id','20000000-0000-0000-0000-000000000001',
  'class_id','30000000-0000-0000-0000-000000000006','section_id','40000000-0000-0000-0000-000000000006')));
select t_ok((select count(*)=12 from fee_dues where student_id=(select v from ids where k='rahul')), '12 monthly dues generated');

-- multi-month collection by accountant
select t_as('00000000-0000-0000-0000-00000000000b');
create temp table pay as select jsonb_build_object('student_id',(select v from ids where k='rahul'),
  'session_id','20000000-0000-0000-0000-000000000001','method_id',(select id from payment_methods where name='Cash'),
  'idempotency_key','60000000-0000-0000-0000-000000000001',
  'items',(select jsonb_agg(jsonb_build_object('due_id',due_id,'amount',2000)) from
     (select due_id from fee_ledger((select v from ids where k='rahul')) order by period_month limit 3) x)) as p;
insert into ids select 'txn', collect_fee(p) from pay;
select t_ok((select total_amount=6000 from fee_transactions where id=(select v from ids where k='txn')), 'one receipt for 3 months = 6000');
select t_ok((select count(distinct period_month)=3 from fee_payment_allocations), '3 months allocated');
select t_ok(collect_fee(p)=(select v from ids where k='txn'), 'retry with same key does not double charge') from pay;
select t_fails(format('select collect_fee(%L)', p - 'idempotency_key'), 'duplicate payment blocked') from pay;
select t_fails($q$ update fee_transactions set total_amount=1 $q$, 'accountant cannot edit transactions');
select t_fails($q$ delete from fee_dues $q$, 'accountant cannot delete dues');
select t_ok((select count(*)=0 from students), 'accountant cannot read students table');
select t_ok((select count(*)=1 from search_fee_students('rahul')), 'accountant can search for fee collection');
update profiles set permissions='{"refund":true}' where id=auth.uid();
select t_ok(not has_perm('refund'), 'accountant cannot grant itself permissions');
update fee_structures set late_fee=999;
select t_ok((select late_fee=0 from fee_structures), 'accountant cannot change fee structure');
select t_fails($q$ select save_teacher_attendance(today_local(), '[]') $q$, 'accountant cannot mark attendance');
select t_fails($q$ select void_fee((select v from ids where k='txn'),'x') $q$, 'accountant cannot void');
select t_fails($q$ select ensure_dues(gen_random_uuid()) $q$, 'internal function not callable');
select t_ok((select count(*)=1 from fee_defaulters() where pending_amount > 0 and full_name='Rahul Sharma'), 'defaulter listed');

-- refund and void
select t_as('00000000-0000-0000-0000-00000000000a');
select refund_fee((select v from ids where k='txn'), (select jsonb_build_array(jsonb_build_object('allocation_id',id,'amount',500))
  from fee_payment_allocations where transaction_id=(select v from ids where k='txn') limit 1), 'test');
select t_ok((select sum(total_amount)=5500 from fee_transactions), 'refund reduces net collection');
select t_ok((select status='partially_refunded' from fee_transactions where id=(select v from ids where k='txn')), 'status updated');
insert into ids select 'txn2', collect_fee((p - 'idempotency_key' - 'items') || jsonb_build_object('items',
  (select jsonb_agg(jsonb_build_object('due_id',due_id,'amount',900,'discount',100)) from
   (select due_id from fee_ledger((select v from ids where k='rahul')) where balance=2000 order by period_month limit 1) x))) from pay;
select void_fee((select v from ids where k='txn2'),'wrong amount');
select t_ok((select sum(total_amount)=5500 from fee_transactions), 'void nets to zero');
select t_ok((select bool_and(discount=0) from fee_dues), 'void restores discount');

-- salary
insert into salary_structures(teacher_id,monthly_salary,effective_from) values ('10000000-0000-0000-0000-000000000001',30000,'2025-04-01');
select t_as('00000000-0000-0000-0000-00000000000b');
select t_ok(generate_salary_records(today_local())=1, 'salary record generated');
select process_salary_payment(jsonb_build_object('record_id',(select id from salary_records),'amount',10000,
  'method_id',(select id from payment_methods where name='Cash')));
select t_ok((select status='partially_paid' from salary_records), 'partial salary');
select t_fails(format('select process_salary_payment(%L)', jsonb_build_object('record_id',(select id from salary_records),'amount',25000,
  'method_id',(select id from payment_methods where name='Cash'))), 'salary overpayment blocked');

-- attendance
select t_as('00000000-0000-0000-0000-00000000000a');
select save_student_attendance('40000000-0000-0000-0000-000000000005', today_local(),
  jsonb_build_array(jsonb_build_object('student_id',(select v from ids where k='rahul'),'status','present')));
select save_student_attendance('40000000-0000-0000-0000-000000000005', today_local(),
  jsonb_build_array(jsonb_build_object('student_id',(select v from ids where k='rahul'),'status','absent')));
select t_ok((select count(*)=1 from student_attendance), 'no duplicate attendance');
select t_ok((select count(*)=1 from audit_logs where action='student_attendance.update'), 'attendance edit audited');
select t_ok((admin_dashboard()->>'month_collection')::numeric = 5500, 'dashboard uses real records');
select t_fails($q$ delete from audit_logs $q$, 'admin cannot delete audit logs');
select t_fails($q$ update profiles set role='admin' where role='teacher' $q$, 'role cannot be changed through API');
select t_fails($q$ delete from classes where name='Class 5' $q$, 'class with history cannot be deleted');

-- teacher isolation
select t_as('00000000-0000-0000-0000-00000000000c');
select t_ok((select count(*)=1 from teacher_students()), 'teacher sees only assigned class');
select t_ok((select count(*)=0 from students), 'teacher cannot read students table');
select t_ok((select count(*)=0 from fee_transactions) and (select count(*)=0 from fee_dues), 'teacher sees no fees');
select t_ok((select count(*)=0 from salary_records) and (select count(*)=0 from salary_structures), 'teacher sees no salary by default');
select t_ok((select count(*)=0 from school_settings), 'teacher cannot read settings');
select t_fails($q$ select finance_summary() $q$, 'teacher cannot open finance');
select t_fails($q$ select save_student_attendance('40000000-0000-0000-0000-000000000005', today_local(), '[]') $q$, 'teacher cannot mark attendance');
select t_fails(format('select teacher_update_student(%L, %L)', (select v from ids where k='other'), '{"mobile":"1"}'), 'teacher cannot edit other class');
select t_fails(format('select teacher_update_student(%L, %L)', (select v from ids where k='rahul'), '{"full_name":"x"}'), 'teacher cannot edit protected field');
select teacher_set_removed((select v from ids where k='rahul'), true, 'moved away');
insert into ids select 'new', teacher_add_student('{"full_name":"New Kid","class_id":"30000000-0000-0000-0000-000000000005","section_id":"40000000-0000-0000-0000-000000000005"}');
select t_fails($q$ select review_class_request(gen_random_uuid(), true) $q$, 'teacher cannot approve own request');

select t_as('00000000-0000-0000-0000-00000000000a');
select t_ok((select count(*)=0 from fee_dues where student_id=(select v from ids where k='new')), 'unapproved student not billed');
select review_class_request((select id from student_enrollments where student_id=(select v from ids where k='new')), true);
select t_ok((select count(*)>0 from fee_dues where student_id=(select v from ids where k='new')), 'approved student billed');

-- promotion keeps history
insert into academic_sessions(id,name,start_date,end_date) values ('20000000-0000-0000-0000-000000000002','S2',
  (select end_date+1 from academic_sessions where name='S1'), (select end_date+365 from academic_sessions where name='S1'));
select t_ok(promote_students('20000000-0000-0000-0000-000000000001', array[(select v from ids where k='rahul')], 'promote',
  '20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000006','40000000-0000-0000-0000-000000000006')=1, 'promotion');
select t_ok((select count(*)=2 from student_enrollments where student_id=(select v from ids where k='rahul')), 'history preserved');

-- deactivation takes effect immediately
reset role;
update profiles set is_active=false where role='teacher';
set role authenticated;
select t_as('00000000-0000-0000-0000-00000000000c');
select t_ok((select count(*)=0 from teacher_students()) and (select count(*)=0 from teachers) and (select count(*)=0 from classes), 'deactivated teacher locked out');
reset role; set role anon;
select t_fails($q$ select * from students $q$, 'anonymous cannot read');
select t_fails($q$ select admin_dashboard() $q$, 'anonymous cannot call functions');
reset role;
\echo ALL TESTS PASSED
