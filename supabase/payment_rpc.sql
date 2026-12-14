-- ============================================================================
-- MukiSoft Stock AI — Atomic Payment Approval & Duplicate TrxID Check RPCs
-- Idempotent: safe to run repeatedly in the Supabase SQL Editor.
-- ============================================================================

-- 1. Safe duplicate TrxID checker (returns boolean only; leaks zero PII)
create or replace function public.check_trx_id_exists(p_trx_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.payment_requests
    where upper(trim(trx_id)) = upper(trim(coalesce(p_trx_id, '')))
  );
$$;

revoke all on function public.check_trx_id_exists(text) from public;
grant execute on function public.check_trx_id_exists(text) to authenticated, service_role;

-- 2. Atomic approval RPC (supports super_admin manual approval + verified auto-claim)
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
