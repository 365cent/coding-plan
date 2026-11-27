import type { Metadata } from "next"
import { PingPageJsonLd } from "@/components/json-ld"
import { Notice } from "@/components/notice"
import { FaqSection } from "@/components/faq-section"
import { PING_ENDPOINTS, PING_FAQS } from "@/lib/ping-endpoints"
import { PingContent } from "./ping-content"

const pingDescription = `在线测试国内外 AI 大模型 API 接口延迟：覆盖阿里云百炼、火山方舟、腾讯云、智谱、Kimi、MiniMax、阶跃星辰 Step Plan、中国电信天翼云、Unity团结引擎 等 ${PING_ENDPOINTS.length} 个国内与海外平台接口，浏览器免登录一键测速，实时展示平均延迟、最快响应、抖动与连通率。结果反映网络连通性与初步响应速度，可供选购 AI Coding Plan 参考，不代表模型实际生成速度。`

export const metadata: Metadata = {
  title: "AI Coding Plan API 测速",
  description: pingDescription,
  keywords:
    "大模型 API, AI 测速, HTTP 延迟, TTFT, Token 速度, 团结 Codely, 百炼, 火山方舟, 智谱, Kimi, Step Plan, 阶跃星辰, 腾讯云",
  alternates: { canonical: "/ping" },
  openGraph: {
    title: "AI Coding Plan API 测速",
    description: pingDescription,
    url: "/ping",
    type: "website",
  },
}

export default function PingPage() {
  return (
    <main id="main-content" className="min-h-screen bg-background text-foreground">
      <PingPageJsonLd endpointCount={PING_ENDPOINTS.length} />

      <section className="px-6 pt-20 pb-6 text-center">
        <p className="text-xs font-semibold text-primary/90 tracking-wider mb-3 uppercase">
          HTTP Ping · {PING_ENDPOINTS.length} 个接口
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl text-balance">
          Coding Plan API 测速
        </h1>
        <p className="mt-3 text-sm text-muted-foreground max-w-2xl mx-auto text-pretty leading-relaxed">
          基于浏览器 HTTP 请求时延测量各平台 API 接口延迟，结果受本地网络环境影响仅作参考
        </p>
      </section>

      <PingContent endpoints={PING_ENDPOINTS} />

      <div className="max-w-7xl mx-auto px-6 pb-6 mt-2">
        <Notice title="测速说明">
          <p>
            当前 HTTP Ping 仅反映客户端到各平台 API 服务器的网络连接延迟。低延迟有助于缩短请求的初始响应周期，但大模型的实际生成速度还取决于模型参数规模、服务端算力分配及限流策略等多重因素。
          </p>
          <p>
            更多详情请查看下方的{" "}
            <a
              href="#faq"
              className="text-primary hover:underline font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
            >
              测速相关问题
            </a>
            。
          </p>
        </Notice>
      </div>

      <FaqSection items={[...PING_FAQS]} />
    </main>
  )
}
