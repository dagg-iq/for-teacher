-- نَهج — أكثر من مادة للمدرّس، والنشاطات ودرجاتها، ونقاط المشاركة

-- ١) المواد. null = المادة الأساسية للصف (classes.subject): لا يتغيّر أي صف موجود
alter table public.classes      add column if not exists more_subjects text[];
alter table public.sections     add column if not exists subjects text[];
alter table public.gradebooks   add column if not exists subject text;
alter table public.slots        add column if not exists subject text;
alter table public.lesson_plans add column if not exists subject text;

-- ٢) نقاط المشاركة: صف لكل حدث (لا عدّاد) كي لا يضيع شيء بين جهازين
create table if not exists public.points (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  student_id uuid not null,
  section_id uuid not null,
  subject text,
  date date not null,
  value double precision not null default 1 check (value between -100 and 100),
  reason text not null default 'answer' check (char_length(reason) <= 40),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

-- المعرّف = activity|student
create table if not exists public.activity_marks (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  activity_id uuid not null,
  student_id uuid not null,
  value double precision,
  mark text check (mark is null or mark in ('absent', 'exempt', 'missing')),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

-- آخر جدول يُنشأ: وجوده يعني للتطبيق أن الترقية كلها مطبّقة
create table if not exists public.activities (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  section_id uuid not null,
  subject text,
  title text not null default 'نشاط' check (char_length(title) between 1 and 200),
  kind text not null default 'activity' check (char_length(kind) <= 40),
  max double precision not null default 10 check (max > 0 and max <= 1000),
  date date not null,
  due date,
  note text,
  counted boolean not null default true,
  batch_id uuid,
  posted jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

do $$
declare t text;
begin
  foreach t in array array['points','activity_marks','activities'] loop
    execute format('create index if not exists %I on public.%I (owner_id, synced_at)', t || '_owner_synced', t);
    execute format('drop trigger if exists touch_synced on public.%I', t);
    execute format('create trigger touch_synced before insert or update on public.%I for each row execute function public.touch_synced_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using (owner_id = (select auth.uid()) and (select public.is_approved())) with check (owner_id = (select auth.uid()) and (select public.is_approved()))', t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ٣) «حذف بياناتي» يشمل الجداول الجديدة
create or replace function public.delete_my_data() returns void
language plpgsql security invoker set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from public.activity_marks where owner_id = uid;
  delete from public.activities where owner_id = uid;
  delete from public.points where owner_id = uid;
  delete from public.grades where owner_id = uid;
  delete from public.attendance where owner_id = uid;
  delete from public.student_notes where owner_id = uid;
  delete from public.students where owner_id = uid;
  delete from public.gradebooks where owner_id = uid;
  delete from public.slots where owner_id = uid;
  delete from public.tasks where owner_id = uid;
  delete from public.lesson_plans where owner_id = uid;
  delete from public.exams where owner_id = uid;
  delete from public.bank_items where owner_id = uid;
  delete from public.sections where owner_id = uid;
  delete from public.classes where owner_id = uid;
  delete from public.teacher_settings where owner_id = uid;
  delete from public.devices where owner_id = uid;
end $$;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
