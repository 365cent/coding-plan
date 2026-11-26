import type { Metadata } from "next"
import { PingPageJsonLd } from "@/components/json-ld"
import { Notice } from "@/components/notice"
import { FaqSection, type FaqItem } from "@/components/faq-section"
import { PING_ENDPOINTS } from "@/lib/ping-endpoints"
import { PingContent } from "./ping-content"

const pingDescription = `在线测试国内外 AI 大模型 API 接口延迟：覆盖阿里云百炼、火山方舟、腾讯云、智谱、Kimi、MiniMax、阶跃星辰 Step Plan、中国电信天翼云、Unity团结引擎 等 ${PING_ENDPOINTS.length} 个国内与海外平台接口，浏览器免登录一键测速，实时展示平均延迟、最快响应、抖动与连通率。结果反映网络连通性与初步响应速度，可供选购 AI Coding Plan 参考，不代表模型实际生成速度。`

const pingFaqs: FaqItem[] = [
  {
    q: "API延迟低是否意味着大模型的响应速度更快？",
    a: "存在相关性，但不完全对等。HTTP Ping 测试主要衡量设备至 API 服务器端点的网络建立及响应时间。低网络延迟是实现快速响应的重要基础，能有效缩减请求前置耗时。然而，大模型实际的输出体感（如首字响应时间 TTFT 和每秒生成吞吐量 TPS）更核心地受制于模型参数规模、厂商下发的推理算力，以及高并发态下的集群限流策略。总体而言，网络延迟是影响用户最终交互体感的子集变量。",
  },
  {
    q: "为什么部分接口的测速状态会显示为“超时”？",
    a: "主要由客户端安全策略拦截或物理网络链路拥堵引起。国际出口流量波动、运营商路由策略、TLS 握手受阻或本地防火墙/代理规则限制均可导致探测请求超时。测速超时客观反映了当前测试节点环境直连目标服务器的受阻状态，但不可直接作为判定该 API 骨干服务产生故障的绝对依据。",
  },
  {
    q: "为什么在服务器发起的API请求，其延迟表现通常优于本地浏览器的测速结果？",
    a: "网络拓扑结构与路由节点的物理差异决定了耗时量级。商业云服务器通常部署于高等级数据中心，具备直连大厂 API 网关的骨干网络支撑；部分场景下（如云上同城内网调用），路由链路得到高度精简，延迟可下探至毫秒级。相对而言，通过个人宽带的客户端链路需经多级市级、省级运营商节点汇集处理，传输损耗客观存在。因此，在生产环境下于服务器端发起部署请求，其实际通讯效率通常优于个人设备的浏览器直接评测。",
  },
]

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

      <FaqSection items={pingFaqs} />
    </main>
  )
}
