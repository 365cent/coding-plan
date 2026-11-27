import type { NextRequest } from "next/server"
import { clampSearchLimit, renderAgentSearchMarkdown } from "@/lib/agent-search"

export const dynamic = "force-dynamic"

const MAX_QUERY_LENGTH = 500
const ALLOW_METHODS = "GET, HEAD, POST, OPTIONS"

const BASE_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": ALLOW_METHODS,
  "Access-Control-Allow-Headers": "*",
}

function getCacheHeaders(isCacheable: boolean): Record<string, string> {
  if (!isCacheable) {
    return {
      "Cache-Control": "no-store",
      "Netlify-CDN-Cache-Control": "no-store",
    }
  }
  return {
    "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=31536000, stale-while-revalidate=86400",
    "Netlify-Vary": "query=q|limit",
  }
}

function badRequest(message: string): Response {
  return new Response(message, {
    status: 400,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...BASE_CORS_HEADERS,
      ...getCacheHeaders(false),
    },
  })
}

function searchMarkdownResponse(query: string, limit: number, cacheable: boolean, headOnly = false): Response {
  const trimmed = query.trim()
  if (!trimmed) {
    return badRequest("Missing query parameter: ?q=")
  }
  if (trimmed.length > MAX_QUERY_LENGTH) {
    return badRequest(`Query exceeds maximum length of ${MAX_QUERY_LENGTH} characters.`)
  }

  const markdown = renderAgentSearchMarkdown(trimmed, limit)
  const headers: Record<string, string> = {
    "Content-Type": "text/markdown; charset=utf-8",
    ...BASE_CORS_HEADERS,
    ...getCacheHeaders(cacheable),
  }

  return new Response(headOnly ? null : markdown, { status: 200, headers })
}

export function GET(request: NextRequest): Response {
  const q = request.nextUrl.searchParams.get("q") ?? ""
  const limit = clampSearchLimit(request.nextUrl.searchParams.get("limit"))
  return searchMarkdownResponse(q, limit, true)
}

export function HEAD(request: NextRequest): Response {
  const q = request.nextUrl.searchParams.get("q") ?? ""
  const limit = clampSearchLimit(request.nextUrl.searchParams.get("limit"))
  return searchMarkdownResponse(q, limit, true, true)
}

export async function POST(request: NextRequest): Promise<Response> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase()
  const rawBody = await request.text()

  let query = ""
  let limit = clampSearchLimit(request.nextUrl.searchParams.get("limit"))

  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(rawBody) as { q?: unknown; limit?: unknown }
      if (typeof parsed.q === "string") {
        query = parsed.q
      }
      if (typeof parsed.limit === "number" || typeof parsed.limit === "string") {
        limit = clampSearchLimit(parsed.limit)
      }
    } catch {
      return badRequest('Invalid JSON body. Expected {"q":"your query"}.')
    }
  } else {
    query = rawBody
  }

  if (!query.trim()) {
    return badRequest('Missing search query. Send plain text or JSON {"q":"your query"}.')
  }

  return searchMarkdownResponse(query, limit, false)
}

export function OPTIONS(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...BASE_CORS_HEADERS,
      Allow: ALLOW_METHODS,
    },
  })
}
