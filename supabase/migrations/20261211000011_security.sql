-- دفعة الأمان (الخطة ١.١، ١.٢، ٠.٣)

-- ١.١: الموافقة التلقائية لبريد المدير تُمنح فقط لمن دخل بحساب Google (البريد موثَّق من Google)
-- حتى لا يتمكن أحد من إنشاء حساب بكلمة سر ببريد المدير فيُفعَّل تلقائياً.
create or replace function public.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  need boolean := coalesce((select (value)::text::boolean from public.app_config where key = 'require_approval'), true);
  is_admin boolean := coalesce(to_jsonb(new)->'raw_app_meta_data'->>'provider', '') = 'google'
    and exists (select 1 from public.admin_emails where email = lower(new.email));
begin
  insert into public.teacher_accounts (id, email, status, decided_at)
  values (new.id, lower(new.email), case when need and not is_admin then 'pending' else 'approved' end,
          case when need and not is_admin then null else now() end)
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.on_auth_user_created() from public, anon, authenticated;

-- ٠.٣: جهاز بساعة متقدّمة لا يستطيع أن يكتب updated_at في المستقبل فيغلب كل تعديل لاحق
create or replace function public.touch_synced_at() returns trigger
language plpgsql as $$
begin
  if new.updated_at > now() + interval '2 minutes' then
    new.updated_at := now() + interval '2 minutes';
  end if;
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    old.synced_at := clock_timestamp();
    return old;
  end if;
  new.synced_at := clock_timestamp();
  if new.owner_id is null then new.owner_id := auth.uid(); end if;
  return new;
end $$;

-- ١.٢: سجل عمليات لوحة الإدارة (لا يصله إلا الخادم بمفتاح الخدمة)
create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_email text not null,
  action text not null,
  target text,
  details jsonb
);
alter table public.admin_audit enable row level security;
create index if not exists admin_audit_at on public.admin_audit (at desc);
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on public.admin_audit to service_role';
  end if;
end $$;

-- ١.٤: حدود استعمال الذكاء الاصطناعي في القاعدة (كانت في ذاكرة الدالة فتُصفَّر مع كل تشغيل بارد)
create table if not exists public.ai_usage (
  owner_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  fn text not null,
  n integer not null default 0,
  primary key (owner_id, day, fn)
);
alter table public.ai_usage enable row level security;

-- يحتسب طلباً واحداً ذرّياً ويعيد العدد بعده، أو null إن بلغ الحد
create or replace function public.ai_take(uid uuid, f text, lim integer) returns integer
language plpgsql security definer set search_path = public as $$
declare c integer;
begin
  insert into public.ai_usage as u (owner_id, day, fn, n) values (uid, (now() at time zone 'utc')::date, f, 1)
  on conflict (owner_id, day, fn) do update set n = u.n + 1 where u.n < lim
  returning n into c;
  delete from public.ai_usage where day < (now() at time zone 'utc')::date - 30 and random() < 0.01;
  return c;
end $$;
revoke all on function public.ai_take(uuid, text, integer) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on public.ai_usage to service_role';
    execute 'grant execute on function public.ai_take(uuid, text, integer) to service_role';
  end if;
end $$;
