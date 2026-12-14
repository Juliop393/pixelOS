import { createServerClient, type CookieOptions } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { AUTH_NEXT_COOKIE, AUTH_NEXT_PARAM, safeNextPath } from "@/lib/auth-next"

export const dynamic = "force-dynamic"

const INTERNAL_HOSTNAMES = new Set(["0.0.0.0", "127.0.0.1", "localhost", "::1"])

function preventCaching(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store")
  return response
}

function parseOrigin(value: string | null | undefined, allowLocal = false) {
  if (!value) return null

  try {
    const url = new URL(value)
    const isLocal = INTERNAL_HOSTNAMES.has(url.hostname)

    if (url.username || url.password) return null
    if (url.protocol !== "https:" && !(allowLocal && isLocal && url.protocol === "http:")) {
      return null
    }
    if (isLocal && !allowLocal) return null

    return url.origin
  } catch {
    return null
  }
}

function firstForwardedValue(value: string | null) {
  return value?.split(",", 1)[0]?.trim() || null
}

function getPublicOrigin(request: NextRequest) {
  const configuredOrigin = parseOrigin(process.env.NEXT_PUBLIC_SITE_URL)
  const requestOrigin = parseOrigin(
    request.nextUrl.origin,
    process.env.NODE_ENV !== "production"
  )

  if (configuredOrigin) {
    const configuredUrl = new URL(configuredOrigin)
    const forwardedHost = firstForwardedValue(request.headers.get("x-forwarded-host"))
    const forwardedProto = firstForwardedValue(request.headers.get("x-forwarded-proto"))

    if (forwardedHost && forwardedProto) {
      const forwardedOrigin = parseOrigin(`${forwardedProto}://${forwardedHost}`)

      // Forwarded headers are only trusted when they match the configured site.
      if (forwardedOrigin && new URL(forwardedOrigin).host === configuredUrl.host) {
        return forwardedOrigin
      }
    }

    return configuredOrigin
  }

  return requestOrigin
}

function createRedirect(request: NextRequest, pathname: string, search = "") {
  const publicOrigin = getPublicOrigin(request)
  const location = publicOrigin
    ? new URL(`${pathname}${search}`, publicOrigin).toString()
    : `${pathname}${search}`

  return preventCaching(
    new NextResponse(null, {
      status: 302,
      headers: { Location: location },
    })
  )
}

// A failed exchange (e.g. an email link opened in another browser) keeps the allowlisted destination.
function redirectToLoginWithError(request: NextRequest, next: string | null) {
  return createRedirect(request, "/login", `?oauth_error=callback${next ? `&${AUTH_NEXT_PARAM}=${encodeURIComponent(next)}` : ""}`)
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")

  // Back to where sign-in was asked for (only allowlisted internal paths), else the dashboard.
  let next: string | null = null
  try {
    next = safeNextPath(decodeURIComponent(request.cookies.get(AUTH_NEXT_COOKIE)?.value ?? ""))
  } catch {
    next = null
  }

  if (!code) {
    return redirectToLoginWithError(request, next)
  }
  const response = createRedirect(request, next ?? "/dashboard")
  response.cookies.set({ name: AUTH_NEXT_COOKIE, value: "", maxAge: 0, path: "/" })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set({ name, value, ...options })
          )
        },
      },
    }
  )

  const { data, error } = await supabase.auth.exchangeCodeForSession(code)

  if (error || !data.session) {
    console.error(
      "Auth callback failed:",
      error?.message ?? "Session missing after code exchange"
    )
    return redirectToLoginWithError(request, next)
  }

  return response
}
