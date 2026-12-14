-- ============================================================================
-- MukiSoft Stock AI — Fix Auto/Manual Payment Subscription Sync & Backfill
-- Idempotent: safe to run repeatedly in the Supabase SQL Editor.
-- Fixes the trigger block where approve_verified_payment_request() updated
-- user_profiles.subscription_ends_at under a regular user's auth.uid().
-- ============================================================================

-- 1. Update profile column protection trigger to honor transaction-local
--    trusted RPC bypass flag (`app.bypass_profile_protection = 'true'`)
--    while keeping permanent owner lock and client-side anti-escalation intact.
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

  -- Trusted server-side SECURITY DEFINER RPCs (e.g. approve_verified_payment_request)
  -- set transaction-local `app.bypass_profile_protection = 'true'` before updating.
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

-- 2. Update approve_verified_payment_request() to set transaction-local
--    bypass flag and verify the user_profiles row was actually updated.
create or replace function public.approve_verified_payment_request(
  p_request_id uuid,
  p_mode text default 'auto'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.payment_requests%rowtype;
  v_new_sub_ends_at timestamptz;
  v_jwt_role text;
  v_mode text;
begin
  v_jwt_role := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_mode := coalesce(nullif(trim(p_mode), ''), 'auto');

  select *
    into v_req
  from public.payment_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Payment request % not found', p_request_id;
  end if;

  -- Authorization guard:
  -- - service_role, SQL Editor (auth.uid() is null), or super_admin can approve any mode
  -- - authenticated owner can finalize their own pending request ONLY in 'auto' mode
  if auth.uid() is not null
     and v_jwt_role <> 'service_role'
     and not public.is_super_admin() then
    if not (v_mode = 'auto' and v_req.user_id = auth.uid() and v_req.status = 'pending') then
      raise exception 'Forbidden: insufficient privileges to approve payment request';
    end if;
  end if;

  if v_req.status = 'approved' then
    select subscription_ends_at
      into v_new_sub_ends_at
    from public.user_profiles
    where id = v_req.user_id;

    return jsonb_build_object(
      'request_id', v_req.id,
      'status', 'approved',
      'already_approved', true,
      'subscription_ends_at', v_new_sub_ends_at
    );
  end if;

  if v_req.status = 'rejected' then
    raise exception 'Rejected payment request % cannot be approved automatically', p_request_id;
  end if;

  update public.payment_requests
  set
    status = 'approved',
    verification_mode = v_mode,
    resolved_at = now()
  where id = p_request_id;

  if v_req.coupon_code is not null and trim(v_req.coupon_code) <> '' then
    update public.promo_coupons
    set used_count = used_count + 1
    where upper(code) = upper(trim(v_req.coupon_code));
  end if;

  -- Allow this trusted RPC transaction to update subscription_ends_at
  perform set_config('app.bypass_profile_protection', 'true', true);

  update public.user_profiles
  set subscription_ends_at =
    greatest(coalesce(subscription_ends_at, now()), now())
    + make_interval(days => greatest(1, v_req.plan_months) * 30)
  where id = v_req.user_id
  returning subscription_ends_at into v_new_sub_ends_at;

  if not found then
    raise exception 'User profile % not found for payment request %', v_req.user_id, p_request_id;
  end if;

  return jsonb_build_object(
    'request_id', v_req.id,
    'status', 'approved',
    'already_approved', false,
    'verification_mode', v_mode,
    'subscription_ends_at', v_new_sub_ends_at
  );
end;
$$;

revoke all on function public.approve_verified_payment_request(uuid, text) from public, anon;
grant execute on function public.approve_verified_payment_request(uuid, text) to authenticated, service_role;

-- 2b. Smart TrxID lookup for distinguishing 'approved' vs caller's 'pending' claim
create or replace function public.lookup_trx_id_for_claim(
  p_trx_id text,
  p_sender_number text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_req public.payment_requests%rowtype;
  v_is_owner boolean;
  v_req_digits text;
  v_input_digits text;
  v_matches_sender boolean;
begin
  select *
    into v_req
  from public.payment_requests
  where upper(trim(trx_id)) = upper(trim(coalesce(p_trx_id, '')))
  limit 1;

  if not found then
    return jsonb_build_object(
      'exists', false,
      'status', null,
      'is_owner', false,
      'matches_sender', false
    );
  end if;

  v_is_owner := (auth.uid() is not null and v_req.user_id = auth.uid());
  v_req_digits := regexp_replace(coalesce(v_req.sender_number, ''), '\D', '', 'g');
  v_input_digits := regexp_replace(coalesce(p_sender_number, ''), '\D', '', 'g');
  v_matches_sender := (
    v_is_owner
    and v_req_digits <> ''
    and v_input_digits <> ''
    and right(v_req_digits, 11) = right(v_input_digits, 11)
  );

  return jsonb_build_object(
    'exists', true,
    'status', v_req.status,
    'is_owner', v_is_owner,
    'matches_sender', v_matches_sender,
    'request_id', case when v_is_owner then v_req.id else null end,
    'plan_months', case when v_is_owner then v_req.plan_months else null end,
    'base_amount_bdt', case when v_is_owner then v_req.base_amount_bdt else null end,
    'discount_amount_bdt', case when v_is_owner then v_req.discount_amount_bdt else null end,
    'final_amount_bdt', case when v_is_owner then v_req.final_amount_bdt else null end,
    'coupon_code', case when v_is_owner then v_req.coupon_code else null end
  );
end;
$$;

revoke all on function public.lookup_trx_id_for_claim(text, text) from public;
grant execute on function public.lookup_trx_id_for_claim(text, text) to authenticated, service_role;

-- 3. One-time idempotent backfill for any already-approved payment_requests
--    whose user_profiles.subscription_ends_at is NULL or shorter than expected
--    (e.g. DLE3U3BMOX / nishat.af27@gmail.com).
do $$
declare
  r record;
begin
  perform set_config('app.bypass_profile_protection', 'true', true);

  for r in
    select
      pr.id as request_id,
      pr.user_id,
      pr.plan_months,
      coalesce(pr.resolved_at, pr.created_at, now()) as effective_resolved_at
    from public.payment_requests pr
    where pr.status = 'approved'
      and pr.user_id is not null
    order by coalesce(pr.resolved_at, pr.created_at, now()) asc
  loop
    update public.user_profiles up
    set subscription_ends_at =
      greatest(
        coalesce(up.subscription_ends_at, r.effective_resolved_at, now()),
        r.effective_resolved_at,
        now()
      ) + make_interval(days => greatest(1, coalesce(r.plan_months, 1)) * 30)
    where up.id = r.user_id
      and (
        up.subscription_ends_at is null
        or up.subscription_ends_at < (r.effective_resolved_at + make_interval(days => greatest(1, coalesce(r.plan_months, 1)) * 30))
      );
  end loop;
end;
$$;

-- 5. Ensure super_admin DELETE policy on payment_requests (does not affect user_profiles)
drop policy if exists "Only super_admin can delete payment_requests" on public.payment_requests;
create policy "Only super_admin can delete payment_requests"
  on public.payment_requests
  for delete
  to authenticated
  using (public.is_super_admin());

-- 4. Ensure Realtime publication includes user_profiles & platform_settings
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'user_profiles'
    ) then
      alter publication supabase_realtime add table public.user_profiles;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'platform_settings'
    ) then
      alter publication supabase_realtime add table public.platform_settings;
    end if;
  end if;
end;
$$;
