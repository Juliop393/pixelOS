"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useStripeCheckout } from "@/components/useStripeCheckout"
import { SUBSCRIPTION_PLANS, formatPrice } from "@/lib/pricing-plans"
import { clearPendingPlan, readPendingPlan, type PendingPlan } from "@/lib/pending-plan"
import styles from "./PendingPlanPrompt.module.css"

/*
 * After signing in (or confirming the email) to buy a plan, the visitor sees the plan they
 * chose on /pricing and decides: continue to Checkout, or try PixelFM for free first.
 * Stripe only opens on that click, through the same endpoint and checks as every plan button.
 */
export default function PendingPlanPrompt() {
  const router = useRouter()
  const checkout = useStripeCheckout("/api/stripe/checkout")
  const [pending, setPending] = useState<PendingPlan | null>(null)

  useEffect(() => {
    setPending(readPendingPlan())
  }, [])

  const plan = pending ? SUBSCRIPTION_PLANS.find((item) => item.id === pending.plan) : undefined
  if (!pending || !plan) return null

  const annual = pending.interval === "annual"
  const price = annual ? plan.annualPrice : plan.monthlyPrice
  const busy = checkout.pending === "pending-plan"

  const tryFree = () => {
    clearPendingPlan()
    setPending(null)
    router.push("/dashboard")
  }

  return (
    <section className={styles.prompt} aria-labelledby="pending-plan-title">
      <span className={styles.kicker}><i aria-hidden="true" />TU PLAN ELEGIDO</span>
      <h2 id="pending-plan-title">
        Elegiste el plan <em>{plan.name}</em> {annual ? "anual" : "mensual"}
      </h2>
      <p>
        {formatPrice(price)} USD / {annual ? "año" : "mes"} · {plan.monthlyCredits} créditos cada mes. Puedes cancelar cuando quieras.
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          disabled={Boolean(checkout.pending)}
          aria-busy={busy}
          // On an error the toast explains it and the prompt stays for a retry, unless the hook
          // dropped the choice (already subscribed).
          onClick={() => void checkout.start("pending-plan", { plan: pending.plan, interval: pending.interval }).then(() => setPending(readPendingPlan()))}
        >
          {busy ? "Abriendo Checkout..." : "Continuar al pago"}
        </button>
        <button type="button" className={styles.secondary} disabled={busy} onClick={tryFree}>
          Probar gratis primero
        </button>
      </div>
    </section>
  )
}
