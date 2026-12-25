import type { Metadata, Viewport } from "next"
import Script from "next/script"
import "./globals.css"
import { WebSiteJsonLd } from "@/components/json-ld"
import { plans } from "@/lib/plans-data"
import { AgentSearchEndpointTemplate, AgentSearchInstructions } from "@/lib/agent-search"
import { SiteOrigin, getMetadataBase } from "@/lib/site-origin"
import { TopFloatingHeader } from "@/components/top-floating-header"
import { SiteFooter } from "@/components/site-footer"

const siteName = "国内Coding Plan对比"
const titleDefault = "国内 Coding Plan 性价比排行 2026 | 价格·模型·用量对比"
const titleTemplate = "%s | Coding Plan 对比"
const description =
  `国内AI Coding Plan（AI编程套餐）性价比对比，2026年持续更新：覆盖OpenDesign、阿里云百炼、字节火山方舟、腾讯云、智谱GLM、Kimi、MiniMax、阶跃星辰Step Plan、华为云、中国电信、Unity团结引擎等${plans.length}家平台，逐项对比月付/年付价格、可用模型、用量限制、首月优惠与每元请求数，并给出性价比排行，帮你快速选出最划算的国内AI编程订阅方案。`

const metadataBase = getMetadataBase()

export const metadata: Metadata = {
  ...(metadataBase ? { metadataBase } : {}),
  title: {
    default: titleDefault,
    template: titleTemplate,
  },
  description,
  keywords: [
    "AI Coding Plan",
    "国内AI编程套餐",
    "Coding Plan对比",
    "OpenDesign",
    "OpenDesign Go",
    "源智未来",
    "Claude Code替代",
    "团结 Codely Plan",
    "火山方舟Coding Plan",
    "GLM Coding Plan",
    "Kimi Code Plan",
    "MiniMax M Plan",
    "Step Plan",
    "阶跃星辰",
    "AI编程工具价格",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "国内 Coding Plan 性价比排行 2026",
    description:
      `${plans.length}家国内平台AI编程套餐横评：OpenDesign、阿里云百炼、字节火山方舟、腾讯云、智谱GLM、Kimi、MiniMax、阶跃星辰Step Plan、天翼云、Unity团结引擎等价格、模型、用量限制、每元请求数一键对比，找出最划算的AI Coding Plan。`,
    url: "/",
    siteName,
    locale: "zh_CN",
    type: "website",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "国内 Coding Plan 性价比排行" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "国内 Coding Plan 性价比排行 2026",
    description: `2026国内AI编程套餐横评：${plans.length}家平台价格·模型·用量·每元请求数对比`,
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.ico', type: 'image/x-icon' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#252525" },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="zh-CN">
      <head>
        <link
          rel="search"
          type="application/opensearchdescription+xml"
          title={siteName}
          href="/opensearch.xml"
        />
        <link
          rel="alternate"
          type="text/plain"
          href={`${SiteOrigin}/llms.txt`}
          title="llms.txt"
        />
        <link
          rel="alternate"
          type="application/json"
          href={`${SiteOrigin}/api/plans.json`}
          title="国内Coding Plan对比 JSON"
        />
        <link
          rel="api-catalog"
          href={`${SiteOrigin}/.well-known/api-catalog`}
          type="application/linkset+json"
        />
        <link
          rel="agent-card"
          href={`${SiteOrigin}/.well-known/agent-card.json`}
          type="application/json"
        />
        <link
          rel="service-desc"
          href={`${SiteOrigin}/.well-known/openapi.yaml`}
          type="text/yaml"
        />
        <meta name="agent:instructions" content={AgentSearchInstructions} />
        <meta name="agent:endpoint" content={AgentSearchEndpointTemplate} />
        <meta name="agent:method" content="GET" />
        <meta name="agent:documentation" content={`${SiteOrigin}/llms.txt`} />
        <WebSiteJsonLd />
      </head>
      <body className="font-sans antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow"
        >
          跳到主要内容
        </a>
        {process.env.NODE_ENV === "production" && (
          <Script
            defer
            data-domain="coding.mcppla.net"
            src="/script.js"
            strategy="lazyOnload"
          />
        )}
        <TopFloatingHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  )
}
