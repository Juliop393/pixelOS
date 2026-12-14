/*
 * Where to send a user after signing in, when they arrived from a flow that needs
 * an account (e.g. choosing a plan while signed out). Only these exact internal
 * paths are accepted, so the parameter can never redirect anywhere else.
 */
const NEXT_PATHS = new Set(["/dashboard/pricing"])

export const AUTH_NEXT_PARAM = "next"
/** Short-lived cookie that carries the destination through the Google OAuth round trip. */
export const AUTH_NEXT_COOKIE = "pf_auth_next"
export const PRICING_NEXT_PATH = "/dashboard/pricing"

export function safeNextPath(value: string | null | undefined): string | null {
  return value && NEXT_PATHS.has(value) ? value : null
}

/**
 * Cookie that carries the destination to /auth/callback (Google OAuth, and the email
 * confirmation link of an account created to buy a plan). Cleared when next is null.
 */
export function authNextCookie(next: string | null, maxAgeSeconds: number, secure: boolean): string {
  const safe = safeNextPath(next)
  const attrs = `Path=/; SameSite=Lax${secure ? "; Secure" : ""}`
  return safe ? `${AUTH_NEXT_COOKIE}=${encodeURIComponent(safe)}; Max-Age=${maxAgeSeconds}; ${attrs}` : `${AUTH_NEXT_COOKIE}=; Max-Age=0; ${attrs}`
}

/** /login or /register keeping a valid destination. */
export function authPath(page: "/login" | "/register", next: string | null): string {
  const safe = safeNextPath(next)
  return safe ? `${page}?${AUTH_NEXT_PARAM}=${encodeURIComponent(safe)}` : page
}
