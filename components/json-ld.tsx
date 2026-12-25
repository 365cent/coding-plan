import { type Plan, planComparableMonthlyPrice } from "@/lib/plans-data"
import { faqItems } from "@/components/faq-section"
import { getSiteOrigin } from "@/lib/site-origin"

function jsonLd(data: unknown) {
  return { __html: JSON.stringify(data) }
}

const siteUrl = getSiteOrigin() ?? ""

export function WebSiteJsonLd() {
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "国内Coding Plan对比",
      alternateName: ["AI Coding Plan 对比", "coding.mcppla.net"],
      ...(siteUrl ? { url: siteUrl } : {}),
      description: "国内主流AI编程套餐（AI Coding Plan / Token Plan / Agent Plan）价格、模型与配额全面横评",
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "国内Coding Plan对比",
      alternateName: ["AI Coding Plan 对比", "coding.mcppla.net"],
      ...(siteUrl ? { url: siteUrl } : {}),
      description: "国内主流AI编程套餐全面横评，持续更新",
      inLanguage: "zh-CN",
      potentialAction: {
        "@type": "SearchAction",
        ...(siteUrl ? { target: `${siteUrl}/?q={search_term_string}` } : {}),
        "query-input": "required name=search_term_string",
      },
    },
  ]

  return <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(data)} />
}

export function WebPageJsonLd() {
  const dateModified = new Date().toISOString().split("T")[0]
  const data = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "国内 Coding Plan 性价比排行 2026",
    ...(siteUrl ? { url: siteUrl } : {}),
    datePublished: "2026-01-01",
    dateModified,
    inLanguage: "zh-CN",
    author: {
      "@type": "Organization",
      name: "国内Coding Plan对比",
      ...(siteUrl ? { url: siteUrl } : {}),
    },
  }

  return <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(data)} />
}

export function DatasetJsonLd({ totalPlans }: { totalPlans: number }) {
  const dateModified = new Date().toISOString().split("T")[0]
  const data = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "国内 AI Coding Plan 套餐价格与配额对比数据集",
    description: `收录 ${totalPlans} 家国内外主流 AI 编程订阅套餐的价格、首月优惠、5小时/周/月配额、支持模型与兼容工具数据，供搜索引擎与大模型引用。`,
    url: `${siteUrl}/api/plans.json`,
    inLanguage: "zh-CN",
    dateModified,
    isAccessibleForFree: true,
    creator: {
      "@type": "Organization",
      name: "国内Coding Plan对比",
      url: siteUrl,
    },
    distribution: [
      {
        "@type": "DataDownload",
        encodingFormat: "application/json",
        contentUrl: `${siteUrl}/api/plans.json`,
      },
      {
        "@type": "DataDownload",
        encodingFormat: "text/plain",
        contentUrl: `${siteUrl}/llms-full.txt`,
      },
    ],
    keywords: [
      "AI Coding Plan",
      "国内AI编程套餐",
      "Token Plan",
      "Agent Plan",
      "OpenDesign Go",
      "源智未来",
      "Claude Code替代",
    ],
  }

  return <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(data)} />
}

type ReturnPolicyCategory =
  | "MerchantReturnFiniteReturnWindow"
  | "MerchantReturnUnlimitedWindow"
  | "MerchantReturnNotPermitted"

type PlanReturnPolicy = {
  category: ReturnPolicyCategory
  days?: number
  link: string
}

const OFFER_VALID_FROM = "2026-01-01"

const DIGITAL_SHIPPING_DETAILS = {
  "@type": "OfferShippingDetails",
  shippingRate: {
    "@type": "MonetaryAmount",
    value: 0,
    currency: "CNY",
  },
  shippingDestination: {
    "@type": "DefinedRegion",
    addressCountry: "CN",
  },
  deliveryTime: {
    "@type": "ShippingDeliveryTime",
    handlingTime: {
      "@type": "QuantitativeValue",
      minValue: 0,
      maxValue: 0,
      unitCode: "DAY",
    },
    transitTime: {
      "@type": "QuantitativeValue",
      minValue: 0,
      maxValue: 0,
      unitCode: "DAY",
    },
  },
} as const

// Verified 2026-12-23 against official vendor agreements, FAQs, and billing docs.
const PLAN_RETURN_POLICIES: Record<string, PlanReturnPolicy> = {
  // Finite refund windows
  ark: {
    category: "MerchantReturnFiniteReturnWindow",
    days: 7,
    link: "https://docs.volcengine.com/docs/ark/coding-plan-personal-faq?lang=zh",
  },
  huawei: {
    category: "MerchantReturnFiniteReturnWindow",
    days: 5,
    link: "https://support.huaweicloud.com/usermanual-billing/unsubscription_topic_2000010.html",
  },
  glm: {
    category: "MerchantReturnFiniteReturnWindow",
    days: 7,
    link: "https://docs.bigmodel.cn/cn/terms/subscription-agreement",
  },
  "opencode-go": {
    category: "MerchantReturnFiniteReturnWindow",
    days: 14,
    link: "https://opencode.ai/legal/refund-policy",
  },
  opendesign: {
    category: "MerchantReturnFiniteReturnWindow",
    days: 2,
    link: "https://open-design.ai/refund-policy/",
  },
  "opendesign-intl": {
    category: "MerchantReturnFiniteReturnWindow",
    days: 2,
    link: "https://open-design.ai/refund-policy/",
  },
  // Discontinued with open refund portal for existing balances
  infini: {
    category: "MerchantReturnUnlimitedWindow",
    link: "https://docs.infini-ai.com/legal/sensitive-personal-information-authorization.html",
  },
  // Non-refundable / no unconditional fixed window
  "ark-agent": {
    category: "MerchantReturnNotPermitted",
    link: "https://docs.volcengine.com/docs/ark/agent-plan-personal-plan-overview?lang=zh",
  },
  "tuanjie-codely": {
    category: "MerchantReturnNotPermitted",
    link: "https://unity.cn/tuanjie/legal/terms-of-service",
  },
  "aliyun-token": {
    category: "MerchantReturnNotPermitted",
    link: "https://help.aliyun.com/zh/model-studio/token-plan-faq",
  },
  "zai-glm": {
    category: "MerchantReturnNotPermitted",
    link: "https://docs.z.ai/legal-agreement/subscription-terms",
  },
  kimi: {
    category: "MerchantReturnNotPermitted",
    link: "https://www.kimi.com/user/agreement/paidServiceAgreement",
  },
  xfyun: {
    category: "MerchantReturnNotPermitted",
    link: "https://maas.xfyun.cn/document/guide/5%E3%80%81%E5%A5%97%E9%A4%90%E8%AE%A2%E9%98%85/5.4%20Token%20Plan%20%E4%B8%AA%E4%BA%BA%E7%89%88.html",
  },
  "xiaomi-mimo": {
    category: "MerchantReturnNotPermitted",
    link: "https://mimo.mi.com/docs/zh-CN/quick-start/terms/user-agreement",
  },
  minimax: {
    category: "MerchantReturnNotPermitted",
    link: "https://platform.minimax.cn/protocol/paid-agreement",
  },
  "step-plan": {
    category: "MerchantReturnNotPermitted",
    link: "https://platform.stepfun.com/docs/zh/agreement/step-plan",
  },
  tencent: {
    category: "MerchantReturnNotPermitted",
    link: "https://cloud.tencent.com/document/product/1823/130060",
  },
  "tencent-general": {
    category: "MerchantReturnNotPermitted",
    link: "https://cloud.tencent.com/document/product/1823/130060",
  },
  scnet: {
    category: "MerchantReturnNotPermitted",
    link: "https://www.scnet.cn/help/docs/mainsite/maas/plans/token-plan.html",
  },
  jdcloud: {
    category: "MerchantReturnNotPermitted",
    link: "https://docs.jdcloud.com/cn/online-buying/refund",
  },
  baidu: {
    category: "MerchantReturnNotPermitted",
    link: "https://cloud.baidu.com/doc/qianfan/s/Dmrabu8b6",
  },
  moorethreads: {
    category: "MerchantReturnNotPermitted",
    link: "https://help.jd.com/user/issue/330-936.html",
  },
  ucloud: {
    category: "MerchantReturnNotPermitted",
    link: "https://www.compshare.cn/docs/modelverse/package_plan/package",
  },
  "cucloud-token": {
    category: "MerchantReturnNotPermitted",
    link: "https://support.cucloud.cn/document/127/591/2357.html?arcid=7080&id=2357",
  },
  "ctyun-coding": {
    category: "MerchantReturnNotPermitted",
    link: "https://www.ctyun.cn/document/11061839/11062372",
  },
  cursor: {
    category: "MerchantReturnNotPermitted",
    link: "https://spacexsi.com/legal/bundled-subscription-terms",
  },
}

function resolveAbsoluteImageUrl(plan: Plan): string | undefined {
  const src = plan.logo?.src ?? "/og-image.png"
  if (/^https?:\/\//i.test(src)) return src
  if (!siteUrl) return undefined
  return `${siteUrl}${src.startsWith("/") ? "" : "/"}${src}`
}

function resolveOfferAvailability(plan: Plan): string {
  const regularTiers = plan.tiers.filter((t) => !t.isFirstMonthOnly)
  if (regularTiers.length > 0 && regularTiers.every((t) => t.discontinuedForNewSales === true)) {
    return "https://schema.org/Discontinued"
  }
  return "https://schema.org/OnlineOnly"
}

function resolveReturnPolicy(plan: Plan) {
  const policy = PLAN_RETURN_POLICIES[plan.id]
  const category: ReturnPolicyCategory = policy?.category ?? "MerchantReturnNotPermitted"
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "CN",
    returnPolicyCategory: `https://schema.org/${category}`,
    ...(category === "MerchantReturnFiniteReturnWindow" && policy?.days != null
      ? {
          merchantReturnDays: policy.days,
          returnFees: "https://schema.org/FreeReturn",
        }
      : {}),
    ...(policy?.link ? { merchantReturnLink: policy.link } : {}),
  }
}

export function ItemListJsonLd({ plans }: { plans: Plan[] }) {
  const priceValidUntil = `${new Date().getUTCFullYear() + 1}-12-31`
  const data = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    ...(siteUrl ? { "@id": `${siteUrl}#itemlist` } : {}),
    name: "国内AI Coding Plan套餐对比列表",
    description: "2026年国内主流AI编程订阅套餐价格对比",
    numberOfItems: plans.length,
    itemListElement: plans.map((plan, idx) => {
      const rawMonthly = planComparableMonthlyPrice(plan)
      const minPrice = rawMonthly !== undefined ? Math.round(rawMonthly) : undefined
      const models = plan.models.slice(0, 3).join("、")
      const desc = `${plan.company}的${plan.product}，支持${models}等模型，最低¥${minPrice ?? "—"}/月`
      const imageUrl = resolveAbsoluteImageUrl(plan)
      return {
        "@type": "ListItem",
        position: idx + 1,
        item: {
          "@type": "Product",
          sku: plan.id,
          category: plan.category,
          name: `${plan.product} — ${plan.company}`,
          description: desc,
          ...(imageUrl ? { image: imageUrl } : {}),
          brand: {
            "@type": "Brand",
            name: plan.company,
          },
          ...(plan.links.official ? { url: plan.links.official } : {}),
          ...(minPrice != null && minPrice > 0
            ? {
                offers: {
                  "@type": "Offer",
                  priceCurrency: "CNY",
                  price: String(minPrice),
                  availability: resolveOfferAvailability(plan),
                  validFrom: OFFER_VALID_FROM,
                  priceValidUntil,
                  hasMerchantReturnPolicy: resolveReturnPolicy(plan),
                  shippingDetails: DIGITAL_SHIPPING_DETAILS,
                  ...(plan.links.official ? { url: plan.links.official } : {}),
                },
              }
            : {}),
        },
      }
    }),
  }

  return <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(data)} />
}

export function FAQPageJsonLd() {
  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  }

  return <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(data)} />
}

export function PingPageJsonLd({ endpointCount }: { endpointCount: number }) {
  const dateModified = new Date().toISOString().split("T")[0]
  const pingUrl = siteUrl ? `${siteUrl}/ping` : undefined
  const data = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "AI Coding Plan API 测速",
    ...(pingUrl ? { url: pingUrl } : {}),
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Any",
    inLanguage: "zh-CN",
    dateModified,
    isAccessibleForFree: true,
    description: `浏览器端在线测试国内外 ${endpointCount} 个 AI Coding Plan 与大模型 API 接口延迟、抖动与连通率。`,
  }

  return <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(data)} />
}

