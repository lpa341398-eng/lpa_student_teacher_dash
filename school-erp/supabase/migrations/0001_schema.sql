-- School ERP: tables, constraints, indexes
create extension if not exists pgcrypto;

create type user_role as enum ('admin','accountant','teacher');
create type student_status as enum ('active','inactive','transferred','passed_out');
create type class_status as enum ('active','completed','archived');
create type enrollment_status as enum ('active','promoted','detained','moved','passed_out','transferred','withdrawn');
create type attendance_status as enum ('present','absent','half_day','leave');
create type component_type as enum ('tuition','admission','annual','examination','transport','other');
create type fee_frequency as enum ('monthly','annual','one_time');
create type txn_type as enum ('payment','refund','reversal');
create type txn_status as enum ('completed','partially_refunded','refunded','voided');
create type salary_status as enum ('pending','partially_paid','paid');

create table profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  role user_role not null,
  full_name text not null check (length(trim(full_name)) > 0),
  email text not null unique,
  phone text,
  is_active boolean not null default true,
  permissions jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table school_settings (
  id int primary key default 1 check (id = 1),
  school_name text not null default 'My School',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  logo_path text,
  timezone text not null default 'Asia/Kolkata',
  allow_partial_payment boolean not null default true,
  max_discount_percent numeric(5,2) not null default 10 check (max_discount_percent between 0 and 100),
  teacher_can_view_salary boolean not null default false,
  teacher_can_view_contacts boolean not null default true,
  teacher_editable_fields text[] not null default '{mobile,guardian_contact,email,address}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into school_settings(id) values (1);

create table counters (key text primary key, value bigint not null);

create table academic_sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  start_date date not null,
  end_date date not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date > start_date and end_date < start_date + interval '18 months')
);
create unique index one_current_session on academic_sessions(is_current) where is_current;

create table classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order int not null default 0,
  capacity int check (capacity > 0),
  status class_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table sections (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  name text not null,
  capacity int check (capacity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, name),
  unique (id, class_id)
);

create table teachers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references profiles(id) on delete restrict,
  teacher_code text not null unique,
  address text,
  joining_date date not null,
  leaving_date date,
  qualification text,
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table teacher_employment_history (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete restrict,
  event text not null,
  event_date date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);

create table accountants (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references profiles(id) on delete restrict,
  accountant_code text not null unique,
  address text,
  joining_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table teacher_subjects (
  teacher_id uuid not null references teachers(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  primary key (teacher_id, subject_id)
);

create table teacher_class_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete cascade,
  session_id uuid not null references academic_sessions(id) on delete restrict,
  class_id uuid not null references classes(id) on delete cascade,
  section_id uuid,
  subject_id uuid references subjects(id) on delete set null,
  is_class_teacher boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (section_id, class_id) references sections(id, class_id) on delete cascade
);
create unique index uq_assignment on teacher_class_assignments
  (teacher_id, session_id, class_id, coalesce(section_id,'00000000-0000-0000-0000-000000000000'), coalesce(subject_id,'00000000-0000-0000-0000-000000000000'));

create table students (
  id uuid primary key default gen_random_uuid(),
  student_code text not null unique,
  admission_no text not null unique,
  full_name text not null check (length(trim(full_name)) > 0),
  father_name text,
  mother_name text,
  date_of_birth date,
  gender text check (gender in ('male','female','other')),
  mobile text,
  guardian_contact text,
  email text,
  address text,
  admission_date date not null default current_date,
  status student_status not null default 'active',
  photo_path text,
  archived_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on students (lower(full_name));
create index on students (status);

create table fee_discounts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  kind text not null check (kind in ('percent','fixed')),
  value numeric(10,2) not null check (value >= 0),
  applies_to text not null default 'tuition' check (applies_to in ('tuition','all')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);

create table student_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  session_id uuid not null references academic_sessions(id) on delete restrict,
  class_id uuid not null references classes(id) on delete restrict,
  section_id uuid not null,
  roll_no int check (roll_no > 0),
  status enrollment_status not null default 'active',
  enrolled_on date not null default current_date,
  ended_on date,
  is_new_admission boolean not null default false,
  uses_transport boolean not null default false,
  discount_id uuid references fee_discounts(id) on delete restrict,
  is_official boolean not null default true,       -- false: added by a teacher, awaiting admin approval
  removed_at timestamptz,                          -- teacher removed from class list, awaiting admin review
  removed_by uuid references profiles(id),
  removal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (section_id, class_id) references sections(id, class_id) on delete restrict
);
create unique index one_active_enrollment on student_enrollments(student_id, session_id) where status = 'active';
create unique index uq_roll on student_enrollments(session_id, section_id, roll_no) where status = 'active';
create index on student_enrollments (session_id, class_id, section_id, status);
create index on student_enrollments (student_id);

create table fee_structures (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references academic_sessions(id) on delete restrict,
  class_id uuid not null references classes(id) on delete cascade,
  due_day int not null default 10 check (due_day between 1 and 28),
  late_fee numeric(10,2) not null default 0 check (late_fee >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, class_id)
);

create table fee_components (
  id uuid primary key default gen_random_uuid(),
  structure_id uuid not null references fee_structures(id) on delete cascade,
  name text not null,
  component_type component_type not null,
  frequency fee_frequency not null,
  due_month int check (due_month between 1 and 12),
  amount numeric(12,2) not null check (amount >= 0),
  charge_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (structure_id, charge_key)
);

create table fee_dues (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  session_id uuid not null references academic_sessions(id) on delete restrict,
  enrollment_id uuid references student_enrollments(id) on delete set null,
  period_month date not null check (extract(day from period_month) = 1),
  charge_key text not null,
  description text not null,
  amount numeric(12,2) not null check (amount >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  due_date date not null,
  is_cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, session_id, period_month, charge_key),
  check (paid_amount + discount <= amount)
);
create index on fee_dues (due_date) where not is_cancelled and paid_amount + discount < amount;
create index on fee_dues (student_id, session_id);

create table payment_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  requires_reference boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into payment_methods(name, requires_reference) values ('Cash',false),('UPI',true),('Bank Transfer',true),('Cheque',true);

create table fee_transactions (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  receipt_no text not null unique,
  type txn_type not null default 'payment',
  status txn_status not null default 'completed',
  original_id uuid references fee_transactions(id),
  student_id uuid not null references students(id) on delete restrict,
  session_id uuid not null references academic_sessions(id) on delete restrict,
  class_id uuid references classes(id) on delete restrict,
  section_id uuid references sections(id) on delete restrict,
  -- snapshots keep old receipts identical even after names or classes change
  student_name text not null,
  admission_no text not null,
  class_name text not null,
  section_name text not null,
  session_name text not null,
  payment_method_id uuid not null references payment_methods(id),
  method_name text not null,
  reference_no text,
  discount_amount numeric(12,2) not null default 0,
  additional_amount numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null,
  remarks text,
  collected_by uuid not null references profiles(id),
  collected_by_name text not null,
  paid_at timestamptz not null default now(),
  paid_on date not null,
  idempotency_key uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on fee_transactions (paid_on);
create index on fee_transactions (student_id);

create table fee_payment_allocations (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references fee_transactions(id) on delete restrict,
  due_id uuid not null references fee_dues(id) on delete restrict,
  source_allocation_id uuid references fee_payment_allocations(id),
  period_month date not null,
  description text not null,
  amount numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);
create index on fee_payment_allocations (transaction_id);
create index on fee_payment_allocations (due_id);

create table salary_structures (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete restrict,
  monthly_salary numeric(12,2) not null check (monthly_salary >= 0),
  effective_from date not null check (extract(day from effective_from) = 1),
  note text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, effective_from)
);

create table salary_records (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete restrict,
  teacher_code text not null,
  teacher_name text not null,
  salary_month date not null check (extract(day from salary_month) = 1),
  base_salary numeric(12,2) not null,
  bonus numeric(12,2) not null default 0,
  deduction numeric(12,2) not null default 0,
  net_payable numeric(12,2) generated always as (base_salary + bonus - deduction) stored,
  amount_paid numeric(12,2) not null default 0 check (amount_paid >= 0),
  status salary_status not null default 'pending',
  last_payment_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, salary_month),
  check (base_salary + bonus - deduction >= amount_paid)
);

create table salary_adjustments (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references salary_records(id) on delete restrict,
  kind text not null check (kind in ('bonus','deduction')),
  amount numeric(12,2) not null check (amount > 0),
  reason text not null,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table salary_payments (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references salary_records(id) on delete restrict,
  teacher_id uuid not null references teachers(id) on delete restrict,
  payment_no text not null unique,
  amount numeric(12,2) not null check (amount > 0),
  payment_date date not null,
  payment_method_id uuid not null references payment_methods(id),
  method_name text not null,
  reference_no text,
  processed_by uuid not null references profiles(id),
  processed_by_name text not null,
  idempotency_key uuid unique,
  created_at timestamptz not null default now()
);
create index on salary_payments (payment_date);

create table student_attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete restrict,
  session_id uuid not null references academic_sessions(id) on delete restrict,
  class_id uuid not null references classes(id) on delete restrict,
  section_id uuid not null references sections(id) on delete restrict,
  date date not null,
  status attendance_status not null,
  remarks text,
  marked_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, date)
);
create index on student_attendance (date, section_id);

create table teacher_attendance (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers(id) on delete restrict,
  date date not null,
  status attendance_status not null,
  remarks text,
  marked_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, date)
);
create index on teacher_attendance (date);

create table audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid,
  user_role user_role,
  user_name text,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on audit_logs (created_at desc);
create index on audit_logs (user_id, created_at desc);

-- updated_at maintenance
create function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$ declare t text; begin
  for t in select table_name from information_schema.columns
           where table_schema='public' and column_name='updated_at' loop
    execute format('create trigger trg_updated_at before update on %I for each row execute function set_updated_at()', t);
  end loop;
end $$;
