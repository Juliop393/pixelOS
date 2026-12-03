-- New monthly allotments for the permanent December 2026 prices.
-- Apply manually after 016-019, in the SAME maintenance window as the new Stripe
-- Prices: Checkout off (STRIPE_LIVE_CHECKOUT_ENABLED unset), then this file, the
-- new STRIPE_PRICE_* values and the code deploy, then Checkout back on.
--
-- What changes: only the two amount lines of credit_engine.grant_subscription_period(UUID, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BOOLEAN)
-- (same signature, same body as 016 otherwise):
--   plan       credits / month   rollover cap
--   starter    120 -> 60         0   (shown as "Basic"; still no rollover)
--   growth     300 -> 150        300 -> 150
--   pro        720 -> 380        720 -> 380
-- Every caller goes through this one function, so monthly renewals
-- (grant_subscription_credits_v3), paid upgrades (grant_subscription_upgrade_credits)
-- and annual slices (deliver_annual_subscription_credits) all use the new amounts.
--
-- What does NOT change: no balance, lot, grant, table, constraint, privilege or
-- other function. Credits already granted stay exactly as they are, and every
-- rule of 014/016 is kept: one grant per (subscription, period_start), rollover
-- = min(unused, old cap, new cap), upgrades keep unused credits, packs and legacy
-- credits untouched, TEST invoices only recorded as 'simulated'.
--
-- Old Prices and late events:
--   * A period already granted (e.g. a 120-credit Starter period) has
--     credits >= the new amount, so a replayed or late invoice for it returns
--     'duplicate' and grants nothing.
--   * The plan comes from the Price paid (src/lib/stripe-plans.ts). Once the
--     STRIPE_PRICE_* values point at the new Prices, an invoice on an old Price
--     maps to no plan: the webhook fails with subscription_price_unknown, Stripe
--     retries, and nothing is granted. Old Prices must therefore never stay
--     mapped after this migration, or a US$19 renewal would receive 60 credits.
--   * The only LIVE subscription on an old Price (2026-12-03) is the owner's own
--     Starter (renews 2026-12-12); it must be canceled or moved to the new Basic
--     Price before that renewal.
--
-- Reversible with: re-run the grant_subscription_period definition of 016 (or
-- this file with 120/300/720 and caps 0/300/720). Credits granted in between
-- are not recalculated.

BEGIN;

-- Applies only on top of the exact 016 amounts; anything else aborts the whole file.
DO $$
DECLARE
  definition TEXT := pg_get_functiondef('credit_engine.grant_subscription_period(UUID, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BOOLEAN)'::regprocedure);
BEGIN
  IF position($q$plan_credits := CASE p_plan WHEN 'starter' THEN 120 WHEN 'growth' THEN 300 WHEN 'pro' THEN 720 END;$q$ IN definition) = 0
     OR position($q$plan_cap := CASE p_plan WHEN 'starter' THEN 0 WHEN 'growth' THEN 300 WHEN 'pro' THEN 720 END;$q$ IN definition) = 0 THEN
    RAISE EXCEPTION '020: grant_subscription_period is not the 016 version; nothing applied';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION credit_engine.grant_subscription_period(
  p_user_id UUID,
  p_subscription_id TEXT,
  p_plan TEXT,
  p_interval TEXT,
  p_livemode BOOLEAN,
  p_period_start TIMESTAMPTZ,
  p_period_end TIMESTAMPTZ,
  p_invoice_id TEXT,
  p_upgrade BOOLEAN DEFAULT false
)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  expiry_grace CONSTANT INTERVAL := '1 day';
  plan_credits INTEGER;
  plan_cap INTEGER;
  subscription_row RECORD;
  existing RECORD;
  existing_user UUID;
  outcome TEXT;
BEGIN
  IF p_subscription_id IS NULL OR p_subscription_id !~ '^sub_[A-Za-z0-9]+$' THEN
    RAISE EXCEPTION 'invalid_subscription_id';
  END IF;
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'invalid_user_id';
  END IF;
  IF p_livemode IS NULL THEN
    RAISE EXCEPTION 'invalid_livemode';
  END IF;
  IF p_invoice_id IS NOT NULL AND p_invoice_id !~ '^in_[A-Za-z0-9]+$' THEN
    RAISE EXCEPTION 'invalid_invoice_id';
  END IF;

  -- The plan decides the amounts; nothing else can. 020: Basic (starter) 60, Growth 150, Pro 380.
  plan_credits := CASE p_plan WHEN 'starter' THEN 60 WHEN 'growth' THEN 150 WHEN 'pro' THEN 380 END;
  plan_cap := CASE p_plan WHEN 'starter' THEN 0 WHEN 'growth' THEN 150 WHEN 'pro' THEN 380 END;
  IF plan_credits IS NULL THEN
    RAISE EXCEPTION 'unsupported_plan';
  END IF;

  -- Always one month of credits per period: an annual invoice period is never accepted here.
  IF p_interval IS NULL OR p_interval NOT IN ('monthly', 'annual') THEN
    RAISE EXCEPTION 'invalid_interval';
  END IF;
  IF p_period_start IS NULL OR p_period_end IS NULL
     OR p_period_end - p_period_start NOT BETWEEN INTERVAL '27 days' AND INTERVAL '32 days' THEN
    RAISE EXCEPTION 'invalid_period';
  END IF;
  IF p_interval = 'monthly' AND p_invoice_id IS NULL THEN
    RAISE EXCEPTION 'invalid_invoice_id';
  END IF;

  SELECT user_id, plan, status, current_period_start, current_period_end, livemode INTO subscription_row
    FROM public.stripe_subscriptions
   WHERE stripe_subscription_id = p_subscription_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'subscription_not_found';
  END IF;
  IF subscription_row.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'subscription_user_mismatch';
  END IF;
  IF subscription_row.plan IS DISTINCT FROM p_plan THEN
    RAISE EXCEPTION 'subscription_plan_mismatch';
  END IF;
  -- 015: a subscription of the other Stripe mode never earns credits in this one.
  IF subscription_row.livemode IS NOT NULL AND subscription_row.livemode IS DISTINCT FROM p_livemode THEN
    RAISE EXCEPTION 'subscription_mode_mismatch';
  END IF;
  -- A monthly slice must lie inside the paid annual term mirrored from Stripe.
  IF p_interval = 'annual' AND (
       subscription_row.current_period_start IS NULL OR subscription_row.current_period_end IS NULL
       OR p_period_start < subscription_row.current_period_start
       OR p_period_end > subscription_row.current_period_end) THEN
    RAISE EXCEPTION 'period_outside_term';
  END IF;

  IF NOT p_livemode THEN
    -- TEST: record once, never touch balances or the engine.
    INSERT INTO public.credit_period_grants
      (user_id, stripe_subscription_id, plan, billing_interval, period_start, period_end, credits, livemode, status, stripe_invoice_id)
    VALUES (p_user_id, p_subscription_id, p_plan, p_interval, p_period_start, p_period_end, plan_credits, false, 'simulated', p_invoice_id)
    ON CONFLICT ON CONSTRAINT credit_period_grants_period_key DO NOTHING;
    IF NOT FOUND THEN
      SELECT user_id INTO existing_user FROM public.credit_period_grants
       WHERE stripe_subscription_id = p_subscription_id AND period_start = p_period_start;
      IF existing_user IS DISTINCT FROM p_user_id THEN
        RAISE EXCEPTION 'period_user_mismatch';
      END IF;
      RETURN 'duplicate';
    END IF;
    RETURN 'simulated';
  END IF;

  -- LIVE: balance lock first (engine order), so duplicates and reservations wait.
  PERFORM 1 FROM public.user_credits WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'credits_row_missing';
  END IF;

  -- An invoice already granted by 012 is never granted again here.
  IF p_invoice_id IS NOT NULL THEN
    SELECT user_id INTO existing_user FROM public.stripe_credit_grants WHERE stripe_invoice_id = p_invoice_id;
    IF FOUND THEN
      IF existing_user IS DISTINCT FROM p_user_id THEN
        RAISE EXCEPTION 'invoice_user_mismatch';
      END IF;
      RETURN 'duplicate';
    END IF;
  END IF;

  SELECT user_id, credits, livemode INTO existing FROM public.credit_period_grants
   WHERE stripe_subscription_id = p_subscription_id AND period_start = p_period_start;
  IF FOUND THEN
    IF existing.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'period_user_mismatch';
    END IF;
    IF existing.livemode IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'period_mode_mismatch';
    END IF;
    IF existing.credits >= plan_credits THEN
      RETURN 'duplicate';
    END IF;
  END IF;

  -- 016: a paid upgrade keeps the unused credits of the period it replaces.
  IF p_upgrade THEN
    outcome := credit_engine.grant_upgrade_period(
      p_user_id,
      'period:' || p_subscription_id || ':' || floor(extract(epoch FROM p_period_start))::BIGINT,
      plan_credits, plan_cap, p_period_end + expiry_grace);
  ELSE
    outcome := credit_engine.grant_period(
      p_user_id,
      'period:' || p_subscription_id || ':' || floor(extract(epoch FROM p_period_start))::BIGINT,
      plan_credits, plan_cap, p_period_end + expiry_grace);
  END IF;

  IF outcome NOT IN ('applied', 'upgraded') THEN
    RETURN outcome; -- duplicate or stale: nothing recorded.
  END IF;

  INSERT INTO public.credit_period_grants
    (user_id, stripe_subscription_id, plan, billing_interval, period_start, period_end, credits, livemode, status, stripe_invoice_id)
  VALUES (p_user_id, p_subscription_id, p_plan, p_interval, p_period_start, p_period_end, plan_credits, true, 'applied', p_invoice_id)
  ON CONFLICT ON CONSTRAINT credit_period_grants_period_key DO UPDATE
     SET plan = EXCLUDED.plan, credits = EXCLUDED.credits, billing_interval = EXCLUDED.billing_interval,
         stripe_invoice_id = COALESCE(EXCLUDED.stripe_invoice_id, public.credit_period_grants.stripe_invoice_id),
         updated_at = now();

  UPDATE public.user_credits SET plan = p_plan, subscription_status = 'active', updated_at = now()
   WHERE user_id = p_user_id;

  RETURN outcome;
END;
$$;

REVOKE ALL ON FUNCTION credit_engine.grant_subscription_period(UUID, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated, service_role;

-- The new amounts are in place and nothing else in the body moved.
DO $$
DECLARE
  definition TEXT := pg_get_functiondef('credit_engine.grant_subscription_period(UUID, TEXT, TEXT, TEXT, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BOOLEAN)'::regprocedure);
BEGIN
  IF position($q$plan_credits := CASE p_plan WHEN 'starter' THEN 60 WHEN 'growth' THEN 150 WHEN 'pro' THEN 380 END;$q$ IN definition) = 0
     OR position($q$plan_cap := CASE p_plan WHEN 'starter' THEN 0 WHEN 'growth' THEN 150 WHEN 'pro' THEN 380 END;$q$ IN definition) = 0
     OR position('120' IN definition) > 0 OR position('720' IN definition) > 0 THEN
    RAISE EXCEPTION '020: unexpected grant_subscription_period definition after replace';
  END IF;
END $$;

COMMIT;
