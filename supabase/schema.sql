-- ============================================================================
-- MukiSoft Stock AI — Supabase PostgreSQL Schema, Triggers & RLS Policies
-- Idempotent: safe to run repeatedly in the Supabase SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

create table if not exists public.platform_settings (
  id int primary key default 1 check (id = 1),
  free_trial_days int not null default 7 check (free_trial_days >= 0),
  monthly_price_bdt numeric not null default 199 check (monthly_price_bdt >= 0),
  yearly_price_bdt numeric not null default 1999 check (yearly_price_bdt >= 0),
  payment_method_label text not null default 'bKash / Nagad Personal (Send Money)',
  payment_receiver_number text not null default '01303595062',
  support_whatsapp_number text not null default '8801303595062',
  support_email text not null default 'contact@mukisoft.tech',
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (
  id,
  free_trial_days,
  monthly_price_bdt,
  yearly_price_bdt,
  payment_method_label,
  payment_receiver_number,
  support_whatsapp_number,
  support_email
)
values (
  1,
  7,
  199,
  1999,
  'bKash / Nagad Personal (Send Money)',
  '01303595062',
  '8801303595062',
  'contact@mukisoft.tech'
)
on conflict (id) do nothing;

create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  role text not null default 'user' check (role in ('user', 'admin', 'super_admin')),
  trial_ends_at timestamptz,
  subscription_ends_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_profiles_email on public.user_profiles (email);
create index if not exists idx_user_profiles_role on public.user_profiles (role);

create table if not exists public.promo_coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_percent numeric not null check (discount_percent > 0 and discount_percent <= 100),
  max_uses int,
  used_count int not null default 0 check (used_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_promo_coupons_code on public.promo_coupons (code);

create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  user_email text not null,
  sender_number text not null,
  trx_id text not null unique,
  plan_months int not null check (plan_months > 0),
  base_amount_bdt numeric not null check (base_amount_bdt >= 0),
  coupon_code text,
  discount_amount_bdt numeric not null default 0 check (discount_amount_bdt >= 0),
  final_amount_bdt numeric not null check (final_amount_bdt >= 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  verification_mode text not null default 'auto',
  admin_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists idx_payment_requests_user_id on public.payment_requests (user_id);
create index if not exists idx_payment_requests_status on public.payment_requests (status);

create table if not exists public.user_watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  ticker text not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, ticker)
);

create index if not exists idx_user_watchlist_user_id on public.user_watchlist (user_id);

-- ----------------------------------------------------------------------------
-- 2. Helper Functions & Triggers
-- ----------------------------------------------------------------------------

-- Non-recursive checks for super_admin and admin roles (used by RLS policies)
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

-- Automatically provision user_profiles row on signup with dynamic free_trial_days
-- and permanent super_admin assignment for mukituislamnishat@gmail.com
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Protect sensitive columns & permanently lock owner super_admin account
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

  -- Permanent owner protection on UPDATE
  if lower(trim(coalesce(old.email, ''))) = 'mukituislamnishat@gmail.com' then
    if new.role <> 'super_admin' then
      raise exception 'Protected owner account cannot be demoted from super_admin';
    end if;
    new.email := old.email;
  end if;

  -- Trusted server-side SECURITY DEFINER RPCs set transaction-local bypass flag
  if v_bypass_protection then
    return new;
  end if;

  -- Regular users cannot self-escalate role or expiry timestamps
  if auth.uid() is not null
     and v_jwt_role <> 'service_role'
     and not public.is_admin_or_super_admin() then
    new.id := old.id;
    new.role := old.role;
    new.trial_ends_at := old.trial_ends_at;
    new.subscription_ends_at := old.subscription_ends_at;
    new.created_at := old.created_at;
  -- Simple admin can adjust trial_ends_at / subscription_ends_at, but cannot alter roles or identity columns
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

-- Automatically stamp updated_at on platform_settings updates
create or replace function public.touch_platform_settings_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_platform_settings_updated_at on public.platform_settings;
create trigger trg_platform_settings_updated_at
  before update on public.platform_settings
  for each row
  execute function public.touch_platform_settings_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Row-Level Security (RLS)
-- ----------------------------------------------------------------------------

alter table public.user_profiles enable row level security;
alter table public.platform_settings enable row level security;
alter table public.promo_coupons enable row level security;
alter table public.payment_requests enable row level security;
alter table public.user_watchlist enable row level security;

-- user_profiles policies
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

drop policy if exists "Only super_admin can insert user_profiles manually" on public.user_profiles;
create policy "Only super_admin can insert user_profiles manually"
  on public.user_profiles
  for insert
  to authenticated
  with check (public.is_super_admin());

drop policy if exists "Only super_admin can delete user_profiles" on public.user_profiles;
create policy "Only super_admin can delete user_profiles"
  on public.user_profiles
  for delete
  to authenticated
  using (public.is_super_admin());

-- platform_settings policies (publicly readable by anon + authenticated; editable only by super_admin)
drop policy if exists "Authenticated users can read platform_settings" on public.platform_settings;
drop policy if exists "Anyone can read platform_settings" on public.platform_settings;
create policy "Anyone can read platform_settings"
  on public.platform_settings
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Only super_admin can insert platform_settings" on public.platform_settings;
create policy "Only super_admin can insert platform_settings"
  on public.platform_settings
  for insert
  to authenticated
  with check (public.is_super_admin());

drop policy if exists "Only super_admin can update platform_settings" on public.platform_settings;
create policy "Only super_admin can update platform_settings"
  on public.platform_settings
  for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Only super_admin can delete platform_settings" on public.platform_settings;
create policy "Only super_admin can delete platform_settings"
  on public.platform_settings
  for delete
  to authenticated
  using (public.is_super_admin());

-- promo_coupons policies
drop policy if exists "Authenticated users can validate active promo_coupons or super_admin views all" on public.promo_coupons;
create policy "Authenticated users can validate active promo_coupons or super_admin views all"
  on public.promo_coupons
  for select
  to authenticated
  using (
    (is_active = true and (expires_at is null or expires_at > now()))
    or public.is_super_admin()
  );

drop policy if exists "Only super_admin can insert promo_coupons" on public.promo_coupons;
create policy "Only super_admin can insert promo_coupons"
  on public.promo_coupons
  for insert
  to authenticated
  with check (public.is_super_admin());

drop policy if exists "Only super_admin can update promo_coupons" on public.promo_coupons;
create policy "Only super_admin can update promo_coupons"
  on public.promo_coupons
  for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Only super_admin can delete promo_coupons" on public.promo_coupons;
create policy "Only super_admin can delete promo_coupons"
  on public.promo_coupons
  for delete
  to authenticated
  using (public.is_super_admin());

-- payment_requests policies
drop policy if exists "Users can view own payment_requests or super_admin views all" on public.payment_requests;
drop policy if exists "Users can view own payment_requests or admin/super_admin views all" on public.payment_requests;
create policy "Users can view own payment_requests or admin/super_admin views all"
  on public.payment_requests
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin_or_super_admin());

drop policy if exists "Users can submit own pending payment_requests" on public.payment_requests;
create policy "Users can submit own pending payment_requests"
  on public.payment_requests
  for insert
  to authenticated
  with check (auth.uid() = user_id and status = 'pending');

drop policy if exists "Only super_admin can update payment_requests" on public.payment_requests;
create policy "Only super_admin can update payment_requests"
  on public.payment_requests
  for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Only super_admin can delete payment_requests" on public.payment_requests;
create policy "Only super_admin can delete payment_requests"
  on public.payment_requests
  for delete
  to authenticated
  using (public.is_super_admin());

-- user_watchlist policies
drop policy if exists "Users can select own watchlist" on public.user_watchlist;
create policy "Users can select own watchlist"
  on public.user_watchlist
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own watchlist" on public.user_watchlist;
create policy "Users can insert own watchlist"
  on public.user_watchlist
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own watchlist" on public.user_watchlist;
create policy "Users can update own watchlist"
  on public.user_watchlist
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own watchlist" on public.user_watchlist;
create policy "Users can delete own watchlist"
  on public.user_watchlist
  for delete
  to authenticated
  using (auth.uid() = user_id);
