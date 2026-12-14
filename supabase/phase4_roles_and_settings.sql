-- ============================================================================
-- MukiSoft Stock AI — Phase 4 Migration: Public Settings, 3-Tier Roles & Owner Guard
-- Idempotent: safe to run on an existing Supabase project.
-- ============================================================================

-- 1. Update user_profiles.role check constraint to ('user', 'admin', 'super_admin')
do $$
declare
  v_conname text;
begin
  for v_conname in
    select conname
    from pg_constraint
    where conrelid = 'public.user_profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.user_profiles drop constraint %I', v_conname);
  end loop;
end $$;

alter table public.user_profiles
  add constraint user_profiles_role_check
  check (role in ('user', 'admin', 'super_admin'));

-- Ensure permanent owner super_admin role if account already exists
update public.user_profiles
set role = 'super_admin'
where lower(trim(email)) = 'mukituislamnishat@gmail.com'
  and role <> 'super_admin';

-- 2. Role helper functions
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_profiles
    where id = auth.uid()
      and role = 'super_admin'
  );
$$;

create or replace function public.is_admin_or_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_profiles
    where id = auth.uid()
      and role in ('admin', 'super_admin')
  );
$$;

-- 3. Update signup trigger to auto-assign super_admin to owner email
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trial_days int;
  v_full_name text;
  v_email text;
  v_role text;
begin
  select coalesce(free_trial_days, 7)
    into v_trial_days
  from public.platform_settings
  where id = 1;

  if v_trial_days is null then
    v_trial_days := 7;
  end if;

  v_email := coalesce(new.email, '');
  v_role := case
    when lower(trim(v_email)) = 'mukituislamnishat@gmail.com' then 'super_admin'
    else 'user'
  end;

  v_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(v_email, '@', 1)
  );

  insert into public.user_profiles (
    id,
    full_name,
    email,
    role,
    trial_ends_at
  )
  values (
    new.id,
    v_full_name,
    v_email,
    v_role,
    case
      when v_trial_days > 0 then now() + make_interval(days => v_trial_days)
      else now()
    end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- 4. Update protection trigger for 3-tier roles + permanent owner protection
create or replace function public.protect_user_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jwt_role text;
  v_bypass_protection boolean;
begin
  v_jwt_role := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_bypass_protection := coalesce(current_setting('app.bypass_profile_protection', true), '') = 'true';

  if tg_op = 'DELETE' then
    if lower(trim(coalesce(old.email, ''))) = 'mukituislamnishat@gmail.com' then
      raise exception 'Protected owner super_admin account cannot be deleted';
    end if;
    return old;
  end if;

  if lower(trim(coalesce(old.email, ''))) = 'mukituislamnishat@gmail.com' then
    if new.role <> 'super_admin' then
      raise exception 'Protected owner account cannot be demoted from super_admin';
    end if;
    new.email := old.email;
  end if;

  if v_bypass_protection then
    return new;
  end if;

  if auth.uid() is not null
     and v_jwt_role <> 'service_role'
     and not public.is_admin_or_super_admin() then
    new.id := old.id;
    new.role := old.role;
    new.trial_ends_at := old.trial_ends_at;
    new.subscription_ends_at := old.subscription_ends_at;
    new.created_at := old.created_at;
  elsif auth.uid() is not null
     and v_jwt_role <> 'service_role'
     and public.is_admin_or_super_admin()
     and not public.is_super_admin() then
    new.id := old.id;
    new.role := old.role;
    new.email := old.email;
    new.created_at := old.created_at;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_user_profile_columns on public.user_profiles;
create trigger trg_protect_user_profile_columns
  before update or delete on public.user_profiles
  for each row
  execute function public.protect_user_profile_sensitive_columns();

-- 5. Update RLS policies
-- platform_settings: readable by anon + authenticated; writable only by super_admin
drop policy if exists "Authenticated users can read platform_settings" on public.platform_settings;
drop policy if exists "Anyone can read platform_settings" on public.platform_settings;
create policy "Anyone can read platform_settings"
  on public.platform_settings
  for select
  to anon, authenticated
  using (true);

-- user_profiles: admin + super_admin can view and update (trigger limits admin to date fields)
drop policy if exists "Users can view own profile or super_admin views all" on public.user_profiles;
drop policy if exists "Users can view own profile or admin/super_admin views all" on public.user_profiles;
create policy "Users can view own profile or admin/super_admin views all"
  on public.user_profiles
  for select
  to authenticated
  using (auth.uid() = id or public.is_admin_or_super_admin());

drop policy if exists "Users can update own non-privileged profile fields or super_admin updates all" on public.user_profiles;
drop policy if exists "Users update own profile or admin/super_admin updates allowed fields" on public.user_profiles;
create policy "Users update own profile or admin/super_admin updates allowed fields"
  on public.user_profiles
  for update
  to authenticated
  using (auth.uid() = id or public.is_admin_or_super_admin())
  with check (auth.uid() = id or public.is_admin_or_super_admin());

-- payment_requests: admin + super_admin can view all; only super_admin can approve/reject/delete
drop policy if exists "Users can view own payment_requests or super_admin views all" on public.payment_requests;
drop policy if exists "Users can view own payment_requests or admin/super_admin views all" on public.payment_requests;
create policy "Users can view own payment_requests or admin/super_admin views all"
  on public.payment_requests
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin_or_super_admin());

drop policy if exists "Only super_admin can delete payment_requests" on public.payment_requests;
create policy "Only super_admin can delete payment_requests"
  on public.payment_requests
  for delete
  to authenticated
  using (public.is_super_admin());

-- Enable Supabase Realtime on platform_settings (safe if already added)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'platform_settings'
    ) then
      alter publication supabase_realtime add table public.platform_settings;
    end if;
  end if;
end $$;
