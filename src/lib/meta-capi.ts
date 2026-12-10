import { createHash } from "node:crypto"
import type Stripe from "stripe"

/*
 * Meta Conversions API (server side), only for "Purchase": the first paid invoice of a new
 * subscription, read from Stripe's invoice.paid webhook. Renewals, upgrades and credit packs are
 * not new customers, so they are never reported as Purchase (they would distort the cost per
 * acquisition Meta optimizes for).
 *
 * Attribution data (Meta's _fbp/_fbc cookies, IP and browser) is captured when the Checkout
 * starts, only if the visitor accepted advertising cookies, and travels in the subscription
 * metadata (see attributionMetadata). Without that consent nothing is sent. No email, name or
 * other contact data is sent: the account is identified by a SHA-256 hash of its id.
 *
 * The event_id is shared with the browser Pixel (purchaseEventId) so Meta keeps one Purchase when
 * both arrive. Off unless META_CAPI_ACCESS_TOKEN and NEXT_PUBLIC_META_PIXEL_ID are set.
 *
 * META_CAPI_TEST_EVENT_CODE is for verification only: while it is set, EVERY Purchase (LIVE
 * included) goes only to Events Manager's "Test events" tab and does not count for optimization.
 * Remove it right after the check. Without it, TEST-mode invoices are never sent.
 */

const GRAPH_VERSION = "v23.0"
// Short: the webhook waits for this, and Stripe must get its answer quickly (credits are already granted).
const SEND_TIMEOUT_MS = 3000

const KEYS = { ads: "pf_ads", fbp: "pf_fbp", fbc: "pf_fbc", ip: "pf_ip", ua: "pf_ua", url: "pf_url" } as const

/** One id per first invoice, shared by the server event and the browser Pixel event. */
export const purchaseEventId = (invoiceId: string) => `purchase_${invoiceId}`

const FBP = /^fb\.\d\.\d{10,13}\.\d{1,25}$/
const FBC = /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_\-.]{10,400}$/
const IP = /^[0-9a-fA-F:.]{3,45}$/

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=")
    if (key === name) return decodeURIComponent(rest.join("="))
  }
  return null
}

/**
 * Subscription metadata with the visitor's Meta attribution, only when they accepted advertising
 * cookies (adsConsent true). Values Meta would reject are dropped; Stripe limits values to 500 chars.
 */
export function attributionMetadata(headers: Headers, adsConsent: boolean, sourceUrl: string): Record<string, string> {
  if (!adsConsent) return {}
  const cookies = headers.get("cookie")
  const fbp = readCookie(cookies, "_fbp")
  const fbc = readCookie(cookies, "_fbc")
  const ip = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || ""
  const ua = headers.get("user-agent")?.trim() ?? ""
  const out: Record<string, string> = { [KEYS.ads]: "1", [KEYS.url]: sourceUrl.slice(0, 500) }
  if (fbp && FBP.test(fbp)) out[KEYS.fbp] = fbp
  if (fbc && FBC.test(fbc) && fbc.length <= 500) out[KEYS.fbc] = fbc
  if (IP.test(ip)) out[KEYS.ip] = ip
  if (ua) out[KEYS.ua] = ua.slice(0, 500)
  return out
}

export type CapiPurchase = {
  eventId: string
  eventTime: number
  value: number
  currency: string
  plan: string | null
  userId: string
  metadata: Record<string, string>
}

/**
 * The Purchase to report for an invoice.paid event, or null with the reason it is not one.
 * Only the first invoice of a subscription (billing_reason subscription_create), paid, with a
 * positive amount, from a visitor who accepted advertising cookies.
 */
export function purchaseFromInvoice(
  invoice: Pick<Stripe.Invoice, "id" | "billing_reason" | "status" | "amount_paid" | "currency" | "status_transitions" | "created">,
  subscription: Pick<Stripe.Subscription, "metadata">,
): { purchase: CapiPurchase } | { skip: string } {
  if (invoice.billing_reason !== "subscription_create") return { skip: "not_first_invoice" }
  if (invoice.status !== "paid") return { skip: "not_paid" }
  if (!invoice.id) return { skip: "no_invoice_id" }
  if (!Number.isInteger(invoice.amount_paid) || invoice.amount_paid <= 0) return { skip: "no_amount" }
  if (!/^[a-z]{3}$/.test(invoice.currency ?? "")) return { skip: "no_currency" }
  const metadata = subscription.metadata ?? {}
  if (metadata[KEYS.ads] !== "1") return { skip: "no_ads_consent" }
  const userId = metadata.supabase_user_id
  if (!userId) return { skip: "no_user" }
  const paidAt = invoice.status_transitions?.paid_at ?? invoice.created
  return {
    purchase: {
      eventId: purchaseEventId(invoice.id),
      eventTime: paidAt,
      value: invoice.amount_paid / 100,
      currency: invoice.currency.toUpperCase(),
      plan: metadata.plan ?? null,
      userId,
      metadata,
    },
  }
}

const sha256 = (value: string) => createHash("sha256").update(value.trim().toLowerCase()).digest("hex")

/** The Conversions API payload for one Purchase (exported for tests; contains no secrets). */
export function capiPayload(purchase: CapiPurchase, testEventCode: string | null) {
  const m = purchase.metadata
  const userData: Record<string, unknown> = { external_id: [sha256(purchase.userId)] }
  if (m[KEYS.fbp]) userData.fbp = m[KEYS.fbp]
  if (m[KEYS.fbc]) userData.fbc = m[KEYS.fbc]
  if (m[KEYS.ip]) userData.client_ip_address = m[KEYS.ip]
  if (m[KEYS.ua]) userData.client_user_agent = m[KEYS.ua]
  const customData: Record<string, unknown> = { value: purchase.value, currency: purchase.currency }
  if (purchase.plan) {
    customData.content_type = "product"
    customData.content_ids = [purchase.plan]
    customData.content_name = purchase.plan
  }
  return {
    data: [{
      event_name: "Purchase",
      event_time: purchase.eventTime,
      event_id: purchase.eventId,
      action_source: "website",
      ...(m[KEYS.url] ? { event_source_url: m[KEYS.url] } : {}),
      user_data: userData,
      custom_data: customData,
    }],
    ...(testEventCode ? { test_event_code: testEventCode } : {}),
  }
}

/**
 * Sends the Purchase for an invoice.paid event. Never throws: a failure is logged and must not
 * make Stripe retry the webhook (credits were already granted). Webhook retries of the same
 * event are already deduplicated by stripe_webhook_events, and Meta drops a repeated event_id.
 */
export async function reportInvoicePurchase(
  invoice: Stripe.Invoice,
  subscription: Stripe.Subscription,
  livemode: boolean,
): Promise<void> {
  try {
    const token = process.env.META_CAPI_ACCESS_TOKEN?.trim()
    const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() ?? ""
    if (!token || !/^\d{5,20}$/.test(pixelId)) return

    const testCode = process.env.META_CAPI_TEST_EVENT_CODE?.trim() || null
    // With a test code everything goes to the Test events tab only; without it, LIVE only.
    if (!livemode && !testCode) return

    const result = purchaseFromInvoice(invoice, subscription)
    if ("skip" in result) {
      if (result.skip !== "not_first_invoice") console.info("Meta CAPI Purchase skipped:", result.skip)
      return
    }

    const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(capiPayload(result.purchase, testCode)),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (!response.ok) {
      const body = await response.text().catch(() => "")
      console.error("Meta CAPI Purchase failed:", response.status, body.slice(0, 200))
      return
    }
    console.info("Meta CAPI Purchase sent:", result.purchase.eventId, livemode ? "live" : "test", testCode ? "(test events only)" : "")
  } catch (error) {
    console.error("Meta CAPI Purchase error:", error instanceof Error ? error.message : "unexpected")
  }
}
