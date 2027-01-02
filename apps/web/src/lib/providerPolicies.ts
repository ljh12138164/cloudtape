import type { SupportedLocale } from "@/i18n/locales";

export type PolicyFieldKey =
  | "payments"
  | "kyc"
  | "refund"
  | "overage"
  | "billing"
  | "extras"
  | "zdr"
  | "hotspot"
  | "dnsLock"
  | "whois"
  | "emailFwd";

export interface ProviderPolicyItem {
  key: PolicyFieldKey;
  label: string;
  value: string;
}

type ProviderPolicyRecord = Partial<Record<PolicyFieldKey, [string, string]>>;

const FIELD_LABELS: Record<SupportedLocale, Record<PolicyFieldKey, string>> = {
  zh: {
    payments: "支付方式",
    kyc: "注册审核 / KYC",
    refund: "计费与退款",
    overage: "超流量 / 出网策略",
    billing: "计费机制",
    extras: "附加能力",
    zdr: "数据隐私 (ZDR)",
    hotspot: "热点与限速",
    dnsLock: "DNS 锁定限制",
    whois: "WHOIS 隐私",
    emailFwd: "邮箱转发与 DNSSEC",
  },
  en: {
    payments: "Payments",
    kyc: "Signup / KYC",
    refund: "Billing & Refund",
    overage: "Traffic / Egress",
    billing: "Pricing Model",
    extras: "Key Features",
    zdr: "Data Privacy (ZDR)",
    hotspot: "Hotspot & FUP",
    dnsLock: "DNS Lock-in",
    whois: "WHOIS Privacy",
    emailFwd: "Email & DNSSEC",
  },
  ja: {
    payments: "支払い方法",
    kyc: "本人確認 / KYC",
    refund: "課金・返金",
    overage: "超過通信 / 転送料",
    billing: "料金体系",
    extras: "主な機能",
    zdr: "データ保持 (ZDR)",
    hotspot: "テザリング / FUP",
    dnsLock: "DNS 制限",
    whois: "WHOIS プライバシー",
    emailFwd: "メール転送 / DNSSEC",
  },
  ko: {
    payments: "결제 수단",
    kyc: "가입 심사 / KYC",
    refund: "과금 및 환불",
    overage: "트래픽 초과 / 아웃바운드",
    billing: "요금 방식",
    extras: "주요 기능",
    zdr: "데이터 보호 (ZDR)",
    hotspot: "핫스팟 / FUP",
    dnsLock: "DNS 잠금",
    whois: "WHOIS 보호",
    emailFwd: "이메일 전달 / DNSSEC",
  },
  es: {
    payments: "Pagos",
    kyc: "Registro / KYC",
    refund: "Facturación y reembolso",
    overage: "Exceso / Salida",
    billing: "Modelo de cobro",
    extras: "Funciones",
    zdr: "Privacidad (ZDR)",
    hotspot: "Hotspot y FUP",
    dnsLock: "Bloqueo DNS",
    whois: "Privacidad WHOIS",
    emailFwd: "Correo y DNSSEC",
  },
  de: {
    payments: "Zahlung",
    kyc: "Prüfung / KYC",
    refund: "Abrechnung & Rückerstattung",
    overage: "Traffic / Egress",
    billing: "Preismodell",
    extras: "Funktionen",
    zdr: "Datenschutz (ZDR)",
    hotspot: "Hotspot & FUP",
    dnsLock: "DNS-Bindung",
    whois: "WHOIS-Schutz",
    emailFwd: "E-Mail & DNSSEC",
  },
};

// Verified semi-static provider policies (zh primary, en fallback for non-zh locales; missing/N/A dimensions render as "—").
const POLICIES: Record<string, ProviderPolicyRecord> = {
  vultr: {
    payments: ["信用卡 / PayPal / 支付宝 / Crypto", "Card / PayPal / Alipay / Crypto"],
    kyc: ["通常免审（新号偶发绑卡验证）", "Usually instant (card check on new accts)"],
    refund: ["按小时计费，删机即停（余额不退）", "Hourly billing; stop on destroy (non-refundable credit)"],
    overage: ["超出流量按 $0.01/GB 计费", "Billed $0.01/GB over quota"],
    extras: ["支持自定义 ISO / BGP / 快照 / 免费 IPv6", "Custom ISO / BGP / Snapshots / Free IPv6"],
  },
  linode: {
    payments: ["信用卡 / PayPal / Google Pay", "Card / PayPal / Google Pay"],
    kyc: ["新号偶发人工风控审核", "Occasional manual fraud check on signup"],
    refund: ["按小时计费（新号 7 天内可申退）", "Hourly billing (7-day refund for new accounts)"],
    overage: ["账号内共享流量池，超出 $0.005/GB", "Pooled transfer; $0.005/GB overage"],
    extras: ["免费 DDoS 防护 / 自定义镜像 / 免费 IPv6 /64", "Free DDoS / Custom images / Free IPv6 /64"],
  },
  bandwagonhost: {
    payments: ["支付宝 / PayPal / 信用卡", "Alipay / PayPal / Card"],
    kyc: ["免 KYC，即买即开", "No KYC; instant provisioning"],
    refund: ["30 天内符合条件可全额退", "30-day refund window (under usage cap)"],
    overage: ["超流量直接暂停，不额外扣费", "Suspended on cap; zero overage charges"],
    extras: ["KiwiVM 一键切换多机房 / 免费快照 / 换 IP $8.79", "KiwiVM DC migration / Free snapshots / IP change $8.79"],
  },
  hetzner_auction: {
    payments: ["信用卡 / PayPal / SEPA（按月出账）", "Card / PayPal / SEPA (monthly invoice)"],
    kyc: ["严格实名 KYC（需护照/身份证，易拒单）", "Strict ID/passport KYC; high rejection rate"],
    refund: ["按小时计费，随时取消不收违约金", "Hourly cap; cancel anytime without lock-in"],
    overage: ["欧盟节点不限流量（1Gbps 共享口）", "Unlimited traffic in EU (1 Gbps port)"],
    extras: ["零安装费 / 免费 DDoS / KVM 控制台 / vSwitch", "Zero setup fee / Free DDoS / Rescue & KVM / vSwitch"],
  },
  hetzner_dedicated: {
    payments: ["信用卡 / PayPal / SEPA", "Card / PayPal / SEPA"],
    kyc: ["严格实名 KYC（需护照/身份证）", "Strict ID/passport KYC"],
    refund: ["按小时封顶（一次性安装费不退）", "Hourly cap (one-time setup fee non-refundable)"],
    overage: ["欧盟不限流量，美/新节点含 20TB 池", "EU unlimited; US/SG include 20 TB"],
    extras: ["免费 DDoS / Rescue 救援系统 / 独立 IPv4 + /64 IPv6", "Free DDoS / Rescue mode / IPv4 + /64 IPv6"],
  },
  ovh_eco: {
    payments: ["信用卡 / PayPal（按区结算）", "Card / PayPal (region-specific)"],
    kyc: ["中度审核（欧/加/美区账号分开）", "Moderate verification (regional accounts)"],
    refund: ["月付制，无试用（通常不退安装费）", "Monthly billing; setup fee non-refundable"],
    overage: ["不限流量（保证带宽外共享口）", "Unmetered traffic"],
    extras: ["免费 Anti-DDoS / IPMI 或救援模式 / 欧洲多机房", "Free Anti-DDoS / Rescue or IPMI / EU & CA DCs"],
  },
  openrouter: {
    payments: ["信用卡 / Crypto（5% 平台充值费）", "Card / Crypto (5% top-up fee)"],
    kyc: ["免 KYC，注册即用", "No KYC; instant API key"],
    billing: ["按实际 Token 预付扣费，单 Key 聚合 300+ 模型", "Prepaid per-token; 1 key for 300+ models"],
    zdr: ["支持开启 Zero Data Retention 路由过滤", "Optional Zero Data Retention (ZDR) routing"],
    extras: ["OpenAI SDK 兼容 / Prompt Cache / 自动故障转移", "OpenAI-compatible / Prompt cache / Fallback routing"],
  },
  deepinfra: {
    payments: ["信用卡（Stripe 预充或按月出账）", "Card via Stripe (prepaid or post-paid)"],
    kyc: ["免 KYC，GitHub / Google 登录即用", "No KYC; GitHub/Google sign-in"],
    billing: ["直连自建推理集群，无聚合加价", "Direct inference pricing; no broker markup"],
    zdr: ["默认不将 API 数据用于模型训练", "API inputs excluded from model training"],
    extras: ["OpenAI SDK 兼容 / 标注量化精度（FP8/BF16）", "OpenAI-compatible / Explicit quantization (FP8/BF16)"],
  },
  huggingface_router: {
    payments: ["信用卡 / HuggingFace Pro 额度与按量结算", "Card / HuggingFace billing (single token)"],
    kyc: ["免 KYC，HuggingFace 账号即用", "No KYC; HuggingFace token sign-in"],
    billing: ["统一路由直通各推理厂商原价，支持对比延迟与吞吐", "Pass-through provider rates with latency & throughput metrics"],
    zdr: ["数据保留策略取决于所选底层推理厂商", "Retention depends on selected inference provider"],
    extras: ["OpenAI SDK 兼容 / 跨厂商对比同一开源模型单价", "OpenAI-compatible / Cross-provider open-weight price benchmark"],
  },
  runpod: {
    payments: ["信用卡 / Crypto（最低 $10 充值）", "Card / Crypto ($10 min top-up)"],
    kyc: ["免 KYC，即开即用", "No KYC; instant deploy"],
    billing: ["按秒计费，支持 Secure 安全云 / Community 社区云 / Spot 竞价", "Per-second billing; Secure, Community & Spot tiers"],
    overage: ["网络持久卷按 GB/月另计，常规入出网免流量费", "Network volumes billed per GB/mo; standard egress free"],
    extras: ["SSH / Docker / Serverless 端点 / 多卡 NVLink", "SSH / Docker / Serverless / Multi-GPU NVLink"],
  },
  shadeform: {
    payments: ["信用卡 / 发票结算（统一聚合多云）", "Card / Invoice (unified multi-cloud billing)"],
    kyc: ["免逐家开户，统一 API 管理", "Single account across 13+ GPU clouds"],
    billing: ["按需时租，聚合 CoreWeave / Lambda / Nebius 等", "On-demand hourly across CoreWeave, Lambda, Nebius, etc."],
    overage: ["遵循底层云商的磁盘与出网政策", "Inherits underlying cloud storage/egress rules"],
    extras: ["标注互联（NVLink / PCIe）/ 一键跨云抢卡", "Shows interconnect (NVLink/PCIe) / Cross-cloud deploy"],
  },
  vast_ai: {
    payments: ["信用卡 / Crypto（预充余额按秒扣费）", "Card / Crypto (prepaid per-second billing)"],
    kyc: ["免 KYC，注册充值即开", "No KYC; instant deploy after top-up"],
    billing: ["全球算力市场竞价与按需时租（仅展示认证且可靠性 ≥98% 节点）", "Marketplace on-demand floors (verified hosts >=98% reliability only)"],
    overage: ["存储与出入网流量按宿主机标价单计", "Storage and ingress/egress billed per host rate"],
    extras: ["RTX 4090/5090、L40S、A100、H100、H200 实时现货地板价", "Live verified floors for RTX 4090/5090, L40S, A100, H100, H200"],
  },
  esimaccess: {
    payments: ["企业/开发者预充值（B2B 批发 API）", "Prepaid balance (B2B wholesale API)"],
    kyc: ["面向代理商与开发者（非普通个人直购）", "Reseller/developer wholesale channel"],
    hotspot: ["多数套餐支持热点，具体看底层运营商", "Tethering supported on most plans"],
    extras: ["标明落地运营商 / IP 出口 / 短信 / 可续充状态", "Exposes MNOs, IP breakout, SMS & top-up flags"],
  },
  airalo: {
    payments: ["信用卡 / Apple Pay / PayPal / 支付宝", "Card / Apple Pay / PayPal / Alipay"],
    kyc: ["个人即买即用（仅香港/台湾等地区依规实名）", "Consumer instant buy (eKYC only where mandated)"],
    hotspot: ["支持热点共享（无限量档可能受 FUP 限速）", "Hotspot allowed (unlimited plans subject to FUP)"],
    extras: ["C 端 App 一键安装 / 多数支持原卡续充", "Consumer app install / Top-up supported on most plans"],
  },
  porkbun: {
    payments: ["信用卡 / PayPal / 支付宝 / Crypto", "Card / PayPal / Alipay / Crypto"],
    dnsLock: ["无锁定，可自由修改任意外部 NS", "No DNS lock-in; custom nameservers allowed"],
    whois: ["免费 WHOIS 隐私保护", "Free WHOIS privacy"],
    emailFwd: ["免费邮箱转发 / 免费 SSL / 支持 DNSSEC", "Free email forwarding / Free SSL / DNSSEC"],
    extras: ["含 ICANN $0.18 费 / 完整 REST API", "ICANN $0.18 fee included / Full REST API"],
  },
  cloudflare_registrar: {
    payments: ["信用卡 / PayPal", "Card / PayPal"],
    dnsLock: ["强制绑定 Cloudflare DNS（不可改第三方 NS）", "Must use Cloudflare DNS (no external NS)"],
    whois: ["免费 WHOIS 隐私保护", "Free WHOIS privacy"],
    emailFwd: ["免费 Email Routing 邮件路由 / 一键 DNSSEC", "Free Email Routing / One-click DNSSEC"],
    extras: ["零加价成本价（注册/续费同价）+ ICANN $0.18", "At-cost wholesale (same reg/renew) + ICANN $0.18"],
  },
  linode_infra: {
    payments: ["信用卡 / PayPal / Google Pay", "Card / PayPal / Google Pay"],
    kyc: ["新号偶发人工风控审核", "Occasional manual verification on new accounts"],
    billing: ["按小时计费、月封顶，支持 1-node / 3-node 高可用", "Hourly billed, monthly cap; 1-node or 3-node HA"],
    overage: ["对象存储超出配额按 GB 计费（含一定出网额度）", "Object storage overage billed per GB"],
    extras: ["托管 MySQL / PostgreSQL / S3 兼容对象存储", "Managed MySQL / PostgreSQL / S3-compatible storage"],
  },
  cloudflare_infra: {
    payments: ["信用卡 / PayPal（免费档可先试用）", "Card / PayPal (generous free tier)"],
    kyc: ["免 KYC，注册即开", "No KYC; instant activation"],
    billing: ["按用量计费，R2 零出网流量费", "Usage-based; R2 charges $0 egress"],
    overage: ["R2 出网流量永久 $0，仅按存储与读写次数计费", "$0 egress forever on R2; pay storage + ops only"],
    extras: ["S3 兼容 / 全球边缘节点 / 免费额度大方", "S3-compatible / Global edge / Generous free tier"],
  },
  digitalocean: {
    payments: ["信用卡 / PayPal / Apple Pay / Google Pay", "Card / PayPal / Apple Pay / Google Pay"],
    kyc: ["新号偶发绑卡或身份风控验证", "Occasional card or identity check on new accounts"],
    refund: ["按秒计费、月封顶，删机即停", "Per-second billing with monthly cap; stop on destroy"],
    overage: ["账号共享流量池，超出 $0.01/GB", "Pooled transfer; $0.01/GB overage"],
    extras: ["全球多机房 / 免费 VPC & 防火墙 / 快照 & 块存储", "Global regions / Free VPC & Firewalls / Snapshots & Volumes"],
  },
  digitalocean_gpu: {
    payments: ["信用卡 / PayPal / 企业账单", "Card / PayPal / Enterprise invoicing"],
    kyc: ["部分高配多卡 GPU 需申请配额", "Multi-GPU quotas may require support approval"],
    billing: ["按秒计费、透明小时单价", "Per-second billing with transparent hourly rates"],
    overage: ["含大额出网流量配额，本地高速临时盘免费", "Generous included bandwidth + local scratch NVMe"],
    extras: ["H100 / H200 / MI300X 现货集群 / 1-Click AI 镜像", "H100 / H200 / MI300X nodes / 1-Click AI images"],
  },
  oci: {
    payments: ["国际信用卡（需预授权验证，不收预付款）", "International credit card (verification hold only)"],
    kyc: ["风控较严（不支持虚拟卡/预付卡）", "Strict anti-fraud check (no prepaid/virtual cards)"],
    refund: ["按秒按量计费，Always Free 档永久免费", "Pay-as-you-go per second; Always Free tier included"],
    overage: ["每月含 10 TB 免费出网流量，超出 $0.0085/GB 起", "10 TB/mo free outbound; from $0.0085/GB thereafter"],
    extras: ["全球区域同价 / Ampere A1 4核24G 永久免费 / 灵活配比", "Uniform global pricing / Always Free A1 ARM / Flex shapes"],
  },
  oci_gpu: {
    payments: ["国际信用卡 / 企业合约", "Credit card / Enterprise contract"],
    kyc: ["需升级付费账号并申请 GPU 服务配额", "Requires paid account + GPU service limit approval"],
    billing: ["按卡小时计费，全球统一单价", "Per-GPU hourly billing; uniform global rates"],
    overage: ["含 10 TB/月免费出网流量", "10 TB/mo free outbound transfer"],
    extras: ["RDMA 集群互联 / H100 / H200 / L40S / MI300X", "RDMA cluster networking / H100 / H200 / L40S / MI300X"],
  },
  fly_io: {
    payments: ["信用卡 / 预付额度（个人免费档含 $5/月）", "Card / Prepaid credits ($5/mo Free plan allowance)"],
    kyc: ["免 KYC，绑卡防滥用验证", "No KYC; card verification for anti-abuse"],
    refund: ["按秒计费，停机仅收根卷存储费", "Per-second billing; stopped Machines pay rootfs only"],
    overage: ["欧美出网 $0.02/GB，亚太 $0.04/GB，入网免费", "Egress $0.02/GB NA/EU, $0.04/GB APAC; ingress free"],
    extras: ["35+ 全球边缘节点 / 共享 IPv4 免费 / 内置 Anycast", "35+ edge regions / Free shared IPv4 / Built-in Anycast"],
  },
  chutes: {
    payments: ["信用卡 / Crypto (TAO)", "Card / Crypto (TAO)"],
    kyc: ["免 KYC，注册即拿 API Key", "No KYC; instant API key"],
    billing: ["按百万 Token 计费，支持 Prompt Cache", "Per-1M-token billing with Prompt Cache discounts"],
    zdr: ["支持 TEE 机密计算节点，不留存对话训练", "TEE confidential compute available; no training on inputs"],
    extras: ["OpenAI SDK 兼容 / 开源模型低价推理 / 标注量化精度", "OpenAI-compatible / Low-cost open weights / Explicit quantization"],
  },
  aquanode: {
    payments: ["信用卡 / Crypto 预充值", "Card / Crypto prepaid balance"],
    kyc: ["免 KYC，即充即租", "No KYC; instant GPU rental"],
    billing: ["聚合多家算力云实时按小时地板价", "Aggregates live hourly floors across multiple GPU clouds"],
    overage: ["存储与带宽按底层算力商标准计费", "Storage and egress follow underlying provider rates"],
    extras: ["覆盖 B200 / H200 / H100 / RTX 4090 / 标注认证状态", "Covers B200 / H200 / H100 / RTX 4090 / Verified badge"],
  },
  roamdune: {
    payments: ["信用卡 / Apple Pay / Google Pay（支持多币种）", "Card / Apple Pay / Google Pay (multi-currency)"],
    kyc: ["免 KYC，即买即扫码激活", "No KYC; instant QR activation"],
    hotspot: ["支持热点共享（Tethering）", "Tethering / hotspot supported"],
    extras: ["C 端旅行流量包 / 支持原卡续充 / 标注 5G 运营商", "B2C travel plans / Top-up supported / Lists 5G carriers"],
  },
  bunny_net: {
    payments: ["信用卡 / PayPal / 加密货币（最低月费 $1）", "Card / PayPal / Crypto ($1/mo minimum)"],
    kyc: ["免 KYC，即开即用", "No KYC; instant activation"],
    billing: ["纯按量计费，Standard 与 Volume 双档可选", "Pay-as-you-go with Standard (119 PoPs) & Volume tiers"],
    overage: ["存储到 CDN 回源流量免费，API 请求免费", "Free storage-to-CDN traffic and free API requests"],
    extras: ["119 全球节点 / 欧盟隐私合规 / Edge Storage 多区复制", "119 global PoPs / GDPR compliant / Geo-replicated storage"],
  },
  requesty: {
    payments: ["信用卡（Stripe 预充或按月出账）", "Card via Stripe (prepaid or monthly)"],
    kyc: ["免 KYC，注册即拿 API Key", "No KYC; instant API key"],
    billing: ["单 Key 聚合 800+ 模型，支持 Prompt Cache 与自动降级", "1 key for 800+ models with Prompt Cache & fallback"],
    zdr: ["按模型标注 ZDR 零数据留存策略，支持按地区路由", "Explicit per-model ZDR flags and geo-routing"],
    extras: ["OpenAI SDK 兼容 / 实时监控与预算上限", "OpenAI-compatible / Spend caps & analytics"],
  },
  vercel_ai_gateway: {
    payments: ["信用卡 / Vercel 账单统一结算", "Card / Unified Vercel billing"],
    kyc: ["免 KYC，Vercel 账号即用", "No KYC; instant with Vercel account"],
    billing: ["零加价（0% Markup）透传上游原价，按实际 Token 计费", "0% markup pass-through provider rates per token"],
    zdr: ["支持按厂商 ZDR 策略筛选，默认不用于训练", "Provider-level ZDR options; no training by default"],
    extras: ["OpenAI & AI SDK 原生兼容 / 全球边缘自动故障转移", "OpenAI & AI SDK native / Edge automatic failover"],
  },
  neon: {
    payments: ["信用卡 / AWS & Azure Marketplace（Free 档免绑卡）", "Card / AWS & Azure Marketplace (Free tier needs no card)"],
    kyc: ["免 KYC，GitHub / Google 登录即开库", "No KYC; instant Postgres with GitHub/Google sign-in"],
    billing: ["纯按量计费（CU-小时 + GB-月），闲置自动缩容至零", "Pure usage billing (CU-hr + GB-mo) with scale-to-zero"],
    overage: ["Launch 每项目含 500 GB 免费公网出网流量", "500 GB/project included public egress on Launch"],
    extras: ["写时复制数据库分支 / 即时时间点恢复 / 内置 Auth 与 Data API", "Copy-on-write branching / Instant PITR / Built-in Auth & Data API"],
  },
  ovh_domain: {
    payments: ["信用卡 / PayPal / SEPA（欧元结算，未税价）", "Card / PayPal / SEPA (EUR billing, ex-VAT)"],
    dnsLock: ["无锁定，可自由修改外部 NS", "No DNS lock-in; custom nameservers allowed"],
    whois: ["支持免费 OwO WHOIS 隐私保护（视 TLD 政策）", "Free OwO WHOIS privacy where TLD permits"],
    emailFwd: ["含免费 DNS 托管与 DNSSEC / 可选免费 5GB 邮箱", "Free DNS & DNSSEC / Optional free 5GB email"],
    extras: ["欧洲国别后缀（.fr / .eu / .de）价格优势明显", "Strong pricing on European ccTLDs (.fr, .eu, .de) & .com"],
  },
};

export function getPolicyFieldLabel(field: PolicyFieldKey, locale: SupportedLocale): string {
  return (FIELD_LABELS[locale] || FIELD_LABELS.en)[field];
}

export function getProviderPolicyValue(slug: string, field: PolicyFieldKey, locale: SupportedLocale): string {
  const v = POLICIES[slug]?.[field];
  if (!v) return "—";
  return locale === "zh" ? v[0] : v[1];
}

export function hasProviderPolicyField(slug: string, field: PolicyFieldKey): boolean {
  return Boolean(POLICIES[slug]?.[field]);
}

export function getProviderPolicyRows(
  slug: string,
  category: string,
  locale: SupportedLocale,
): ProviderPolicyItem[] {
  if (!POLICIES[slug]) return [];
  const fields: PolicyFieldKey[] =
    category === "vps"
      ? ["payments", "kyc", "refund", "overage", "extras"]
      : category === "ai"
      ? slug === "openrouter" || slug === "deepinfra" || slug === "huggingface_router" || slug === "chutes" || slug === "requesty" || slug === "vercel_ai_gateway"
        ? ["payments", "billing", "zdr", "kyc", "extras"]
        : ["payments", "billing", "overage", "kyc", "extras"]
      : category === "esim"
      ? ["payments", "kyc", "hotspot", "extras"]
      : slug === "porkbun" || slug === "cloudflare_registrar" || slug === "ovh_domain" || slug === "namesilo"
      ? ["dnsLock", "whois", "emailFwd", "payments", "extras"]
      : ["payments", "billing", "overage", "extras"];

  return fields.map((key) => ({
    key,
    label: getPolicyFieldLabel(key, locale),
    value: getProviderPolicyValue(slug, key, locale),
  }));
}
