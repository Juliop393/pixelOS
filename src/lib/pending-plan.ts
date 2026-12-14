/*
 * The plan a signed-out visitor chose on /pricing, kept in this browser while they
 * sign in or confirm their email, so /dashboard/pricing can offer to continue to it.
 * It only names a catalog plan and interval: the Checkout endpoint still decides the
 * Price, the user and whether they may buy. Nothing here opens Stripe by itself.
 */
import { SUBSCRIPTION_PLANS, isBillingInterval, isPlanCheckoutReady, type BillingInterval, type PlanId } from "@/lib/pricing-plans"

export const PENDING_PLAN_KEY = "pf_pending_plan"
/** Long enough to confirm an email later the same day; an older choice is ignored. */
export const PENDING_PLAN_TTL_MS = 24 * 60 * 60 * 1000

export interface PendingPlan {
  plan: PlanId
  interval: BillingInterval
  savedAt: number
}

/** A stored value is used only if it names a sellable catalog plan and is recent. */
export function parsePendingPlan(raw: string | null, now: number): PendingPlan | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== "object") return null
    const { plan, interval, savedAt } = value as Record<string, unknown>
    const known = SUBSCRIPTION_PLANS.find((item) => item.id === plan)
    if (!known || !isBillingInterval(interval) || !isPlanCheckoutReady(known.id, interval)) return null
    if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return null
    if (savedAt > now || now - savedAt > PENDING_PLAN_TTL_MS) return null
    return { plan: known.id, interval, savedAt }
  } catch {
    return null
  }
}

export function savePendingPlan(plan: unknown, interval: unknown) {
  const pending = parsePendingPlan(JSON.stringify({ plan, interval, savedAt: Date.now() }), Date.now())
  if (!pending) return
  try {
    localStorage.setItem(PENDING_PLAN_KEY, JSON.stringify(pending))
  } catch {
    // Storage unavailable (private mode): the visitor simply picks the plan again.
  }
}

export function readPendingPlan(): PendingPlan | null {
  try {
    const raw = localStorage.getItem(PENDING_PLAN_KEY)
    const pending = parsePendingPlan(raw, Date.now())
    // Expired or tampered values are dropped so they never come back.
    if (raw && !pending) localStorage.removeItem(PENDING_PLAN_KEY)
    return pending
  } catch {
    return null
  }
}

export function clearPendingPlan() {
  try {
    localStorage.removeItem(PENDING_PLAN_KEY)
  } catch {
    // Nothing stored.
  }
}
