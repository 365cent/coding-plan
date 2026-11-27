const HOMEPAGE_LINK_HEADER = [
  '</.well-known/search>; rel="search"; type="text/markdown"',
  '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
  '</.well-known/agent-card.json>; rel="agent-card"; type="application/json"',
  '</.well-known/openapi.yaml>; rel="service-desc"; type="text/yaml"',
  '</llms.txt>; rel="describedby"; type="text/plain"',
].join(", ")

const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
]

// Static HTML pages: 60s fresh + 24h SWR in browser (0-RTT repeat loads);
// shared Netlify Durable CDN cache auto-invalidated on every deploy.
const PAGE_CACHE_HEADERS = [
  { key: "Cache-Control", value: "public, max-age=60, stale-while-revalidate=86400" },
  { key: "Netlify-CDN-Cache-Control", value: "public, durable, s-maxage=31536000, stale-while-revalidate=86400" },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2592000,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
      {
        source: "/",
        headers: [
          ...PAGE_CACHE_HEADERS,
          { key: "Link", value: HOMEPAGE_LINK_HEADER },
        ],
      },
      {
        source: "/ping",
        headers: PAGE_CACHE_HEADERS,
      },
      {
        source: "/sitemap.xml",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" },
          { key: "Netlify-CDN-Cache-Control", value: "public, durable, s-maxage=31536000, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/.well-known/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, HEAD, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "*" },
        ],
      },
      {
        source: "/.well-known/search",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, HEAD, POST, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "*" },
        ],
      },
    ]
  },
}

export default nextConfig
