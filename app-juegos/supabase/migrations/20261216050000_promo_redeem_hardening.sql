-- Promo codes: stop code-guessing and over-redeeming. The redeem-promo-code edge function now calls
-- redeem_promo_code() (service role only), which does everything in one atomic step:
--   * max 10 attempts per user per hour (right or wrong), so a code can't be brute-forced
--   * a user can redeem a given code once
--   * the redemption counter is bumped with a single guarded UPDATE, so two people redeeming the
--     last slot at the same moment can't both get it
--   * a user who already has a paid plan keeps it (the old function overwrote their subscription row)
create table public.promo_attempts (
  id bigserial primary key,
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);
create index promo_attempts_user_idx on public.promo_attempts (user_id, attempted_at desc);
alter table public.promo_attempts enable row level security;
revoke all on public.promo_attempts from anon, authenticated;

create table public.promo_redemptions (
  user_id uuid not null,
  code text not null,
  redeemed_at timestamptz not null default now(),
  primary key (user_id, code)
);
alter table public.promo_redemptions enable row level security;
revoke all on public.promo_redemptions from anon, authenticated;

create or replace function public.redeem_promo_code(p_user uuid, p_code text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  c text := upper(btrim(coalesce(p_code, '')));
  updated integer;
begin
  if char_length(c) = 0 or char_length(c) > 64 then return 'invalid'; end if;
  delete from public.promo_attempts where attempted_at < now() - interval '1 day';
  if (select count(*) from public.promo_attempts where user_id = p_user and attempted_at > now() - interval '1 hour') >= 10 then
    return 'rate_limited';
  end if;
  insert into public.promo_attempts (user_id) values (p_user);

  if exists (select 1 from public.subscriptions where user_id = p_user and status in ('active','trialing') and provider <> 'promo') then
    return 'has_plan';
  end if;
  if exists (select 1 from public.promo_redemptions where user_id = p_user and code = c) then
    return 'already_used';
  end if;

  update public.promo_codes
     set times_redeemed = times_redeemed + 1
   where code = c and active and (max_redemptions is null or times_redeemed < max_redemptions);
  get diagnostics updated = row_count;
  if updated = 0 then
    if exists (select 1 from public.promo_codes where code = c and active) then return 'fully_redeemed'; end if;
    return 'invalid';
  end if;

  insert into public.promo_redemptions (user_id, code) values (p_user, c);
  insert into public.subscriptions (user_id, provider, status, plan, updated_at)
  values (p_user, 'promo', 'active', 'promo', now())
  on conflict (user_id) do update set provider = 'promo', status = 'active', plan = 'promo', updated_at = now();
  return 'ok';
end;
$$;
revoke all on function public.redeem_promo_code(uuid, text) from public, anon, authenticated;
grant execute on function public.redeem_promo_code(uuid, text) to service_role;
