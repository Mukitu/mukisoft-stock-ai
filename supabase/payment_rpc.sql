-- ============================================================================
-- MukiSoft Stock AI — Atomic Payment Approval RPC (Phase 2)
-- Idempotent: safe to run repeatedly in the Supabase SQL Editor.
-- ============================================================================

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
begin
  v_jwt_role := coalesce(current_setting('request.jwt.claim.role', true), '');

  -- Allow service_role (backend auto-verification), SQL Editor (auth.uid() is null),
  -- or authenticated super_admin. Block regular users from self-approving.
  if auth.uid() is not null
     and v_jwt_role <> 'service_role'
     and not public.is_super_admin() then
    raise exception 'Forbidden: insufficient privileges to approve payment request';
  end if;

  select *
    into v_req
  from public.payment_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Payment request % not found', p_request_id;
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

  update public.payment_requests
  set
    status = 'approved',
    verification_mode = coalesce(nullif(trim(p_mode), ''), 'auto'),
    resolved_at = now()
  where id = p_request_id;

  if v_req.coupon_code is not null and trim(v_req.coupon_code) <> '' then
    update public.promo_coupons
    set used_count = used_count + 1
    where upper(code) = upper(trim(v_req.coupon_code));
  end if;

  update public.user_profiles
  set subscription_ends_at =
    greatest(coalesce(subscription_ends_at, now()), now())
    + make_interval(days => greatest(1, v_req.plan_months) * 30)
  where id = v_req.user_id
  returning subscription_ends_at into v_new_sub_ends_at;

  return jsonb_build_object(
    'request_id', v_req.id,
    'status', 'approved',
    'already_approved', false,
    'verification_mode', coalesce(nullif(trim(p_mode), ''), 'auto'),
    'subscription_ends_at', v_new_sub_ends_at
  );
end;
$$;

revoke all on function public.approve_verified_payment_request(uuid, text) from public, anon;
grant execute on function public.approve_verified_payment_request(uuid, text) to authenticated, service_role;
