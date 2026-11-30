-- نَهج — أداة إنشاء الأسئلة: أوراق الامتحانات (الورقة كاملة في doc) وبنك الأسئلة
create table if not exists public.exams (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  grade text not null default 'int1',
  kind text not null default 'custom',
  total numeric not null default 100,
  doc jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'ready', 'printed')),
  section_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

create table if not exists public.bank_items (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null,
  body jsonb not null default '{}'::jsonb,
  grade text,
  unit text,
  skill text,
  difficulty text check (difficulty is null or difficulty in ('easy', 'medium', 'hard')),
  tags text[] not null default '{}',
  used_in jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

do $$
declare t text;
begin
  foreach t in array array['exams','bank_items'] loop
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

-- «حذف بياناتي» يشمل الأوراق والبنك
create or replace function public.delete_my_data() returns void
language plpgsql security invoker set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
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
