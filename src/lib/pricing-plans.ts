/*
 * Commercial catalog of PixelFM: the single source for names, prices, credits,
 * features and packs. It is imported by client code, so it must stay free of
 * secrets and Price IDs: the Stripe mapping lives server-side in stripe-plans.ts.
 */

/*
 * Video tiers. The browser only names a tier; the server charges these credits
 * and picks the model from this table (see src/lib/video-models.ts).
 */
export type VideoModelId = "rapid" | "premium"

export interface VideoModel {
  id: VideoModelId
  label: string
  detail: string
  credits: number
  durationSeconds: number
}

export const VIDEO_MODELS: VideoModel[] = [
  { id: "rapid", label: "Video Rápido", detail: "Buena calidad visual para explorar ideas y crear más variaciones", credits: 10, durationSeconds: 10 },
  { id: "premium", label: "Video Premium", detail: "Mayor detalle y fluidez para un acabado superior", credits: 20, durationSeconds: 10 },
]

export const DEFAULT_VIDEO_MODEL: VideoModelId = "rapid"

export const isVideoModelId = (value: unknown): value is VideoModelId => VIDEO_MODELS.some((model) => model.id === value)

export const getVideoModel = (id: VideoModelId): VideoModel => VIDEO_MODELS.find((model) => model.id === id)!

const RAPID_VIDEO = getVideoModel("rapid")
const PREMIUM_VIDEO = getVideoModel("premium")

/** video: the cheapest tier, used for "up to N videos" outcomes. */
export const CREDIT_COST = { image: 1, video: RAPID_VIDEO.credits, premiumVideo: PREMIUM_VIDEO.credits } as const

export const VIDEO_DURATION_SECONDS = RAPID_VIDEO.durationSeconds

export const FREE_SIGNUP_CREDITS = 15

export const FREE_CREDITS_COPY = `${FREE_SIGNUP_CREDITS} créditos gratis · Sin tarjeta`

export const CREDIT_RATES = [
  `Imagen: ${CREDIT_COST.image} crédito`,
  `Video Rápido (${RAPID_VIDEO.durationSeconds} s): ${RAPID_VIDEO.credits} créditos`,
  `Video Premium (${PREMIUM_VIDEO.durationSeconds} s): ${PREMIUM_VIDEO.credits} créditos`,
]

export const videosFor = (credits: number) => Math.floor(credits / CREDIT_COST.video)

/** Whole amounts as-is ($12), cents always with two decimals ($6.99). */
export const formatPrice = (amount: number) => `$${Number.isInteger(amount) ? amount : amount.toFixed(2)}`

export type PlanId = "starter" | "growth" | "pro"

export interface SubscriptionPlan {
  id: PlanId
  name: string
  monthlyPrice: number
  /** Billed once a year; the credits are still delivered month by month. */
  annualPrice: number
  monthlyCredits: number
  audience: string
  recommended: boolean
  /** Short argument shown under the price. */
  note?: string
  /** One-line reminder of how the plan treats unused credits. */
  creditRule?: string
  rollover: boolean
  /** Full list for the pricing pages. */
  features: string[]
  /** Compact list for the landing, shown after the monthly credits. */
  highlights: string[]
  landingCta: string
}

const EXTRA_CREDITS = "Compra créditos extra cuando quieras"
const ROLLOVER = "Los créditos no usados pasan al siguiente mes"
const ROLLOVER_CAP = "Acumulación máxima: una asignación mensual adicional"
export const FORMATS = "Imágenes en 1:1, 4:5 y 9:16; videos en 9:16"

/*
 * Permanent prices since December 2026. The credit amounts must match migration
 * 020 (credit_engine.grant_subscription_period), which is what really grants them;
 * the internal ids stay starter / growth / pro ("Basic" is only the shown name).
 */
export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: "starter",
    name: "Basic",
    monthlyPrice: 6.99,
    annualPrice: 69.99,
    monthlyCredits: 60,
    audience: "Para emprendedores y pequeñas tiendas que producen anuncios algunas veces al mes.",
    recommended: false,
    note: "La forma más económica de empezar.",
    creditRule: "Los créditos mensuales vencen al renovar.",
    rollover: false,
    features: [
      "Imágenes y videos con IA",
      "Modo Simple, Modo Pro y PixelIA",
      FORMATS,
      "Uso comercial",
      "Sin marca de agua",
      EXTRA_CREDITS,
    ],
    highlights: ["Imágenes y videos con IA", "Modo Simple, Modo Pro y PixelIA", "Créditos mensuales sin acumulación"],
    landingCta: "Empezar con Basic",
  },
  {
    id: "growth",
    name: "Growth",
    monthlyPrice: 16.99,
    annualPrice: 169.99,
    monthlyCredits: 150,
    audience: "Para pymes y marketers que prueban anuncios cada semana.",
    recommended: true,
    note: "2.5× los créditos de Basic, con acumulación.",
    rollover: true,
    features: [
      "Todo lo incluido en Basic",
      ROLLOVER,
      ROLLOVER_CAP,
      EXTRA_CREDITS,
    ],
    highlights: ["Todo lo incluido en Basic", ROLLOVER, ROLLOVER_CAP],
    landingCta: "Elegir Growth",
  },
  {
    id: "pro",
    name: "Pro",
    monthlyPrice: 38.99,
    annualPrice: 389.99,
    monthlyCredits: 380,
    audience: "Para media buyers, agencias pequeñas y equipos de mayor volumen.",
    recommended: false,
    note: "Más créditos por cada dólar.",
    rollover: true,
    features: [
      "Todo lo incluido en Growth",
      ROLLOVER,
      ROLLOVER_CAP,
      EXTRA_CREDITS,
    ],
    highlights: ["Todo lo incluido en Growth", ROLLOVER, ROLLOVER_CAP],
    landingCta: "Elegir Pro",
  },
]

export type BillingInterval = "monthly" | "annual"

export const isBillingInterval = (value: unknown): value is BillingInterval => value === "monthly" || value === "annual"

/*
 * What can be bought. A plan and interval are ready only when the Stripe
 * webhook grants its credits (migration 014: all three plans, monthly and
 * annual). The Checkout endpoint enforces this same table, so the buttons and
 * the server never disagree; the server also needs the Price ID, and for
 * annual plans the monthly delivery job (see stripe-plans.ts).
 */
const CHECKOUT_READY: Record<PlanId, Record<BillingInterval, boolean>> = {
  starter: { monthly: true, annual: true },
  growth: { monthly: true, annual: true },
  pro: { monthly: true, annual: true },
}

export const isPlanCheckoutReady = (plan: PlanId, interval: BillingInterval) => CHECKOUT_READY[plan][interval]

export type CreditPackId = "small" | "medium" | "large"

export interface CreditPack {
  id: CreditPackId
  credits: number
  price: number
  tagline: string
  emphasized: boolean
}

export const CREDIT_PACK_RULES = {
  subscribersOnly: true,
  validityMonths: 12,
  stackable: true,
  survivesCancellation: true,
}

export const CREDIT_PACKS: CreditPack[] = [
  { id: "small", credits: 60, price: 12, tagline: "Para un impulso puntual", emphasized: false },
  { id: "medium", credits: 180, price: 29, tagline: "Para una campaña", emphasized: true },
  { id: "large", credits: 480, price: 69, tagline: "Para periodos de mayor producción", emphasized: false },
]
