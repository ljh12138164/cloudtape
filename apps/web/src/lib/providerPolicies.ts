import type { SupportedLocale } from "@/i18n/locales";

export interface ProviderPolicyItem {
  key: string;
  labelZh: string;
  labelEn: string;
  valueZh: string;
  valueEn: string;
}

interface ProviderPolicyRecord {
  payments?: [string, string];
  kyc?: [string, string];
  refund?: [string, string];
  overage?: [string, string];
  billing?: [string, string];
  extras?: [string, string];
  zdr?: [string, string];
  hotspot?: [string, string];
  dnsLock?: [string, string];
  whois?: [string, string];
  emailFwd?: [string, string];
}

// Verified semi-static provider policies (missing or N/A dimensions render as "—").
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
};

export function getProviderPolicyRows(
  slug: string,
  category: string,
  locale: SupportedLocale,
): ProviderPolicyItem[] {
  const rec = POLICIES[slug] || {};
  const isZh = locale === "zh";
  const pick = (v?: [string, string]) => (v ? (isZh ? v[0] : v[1]) : "—");

  if (category === "vps") {
    return [
      { key: "payments", labelZh: "支付方式", labelEn: "Payments", valueZh: pick(rec.payments), valueEn: pick(rec.payments) },
      { key: "kyc", labelZh: "注册审核 / KYC", labelEn: "Signup / KYC", valueZh: pick(rec.kyc), valueEn: pick(rec.kyc) },
      { key: "refund", labelZh: "计费与退款", labelEn: "Billing & Refund", valueZh: pick(rec.refund), valueEn: pick(rec.refund) },
      { key: "overage", labelZh: "超流量策略", labelEn: "Traffic Overage", valueZh: pick(rec.overage), valueEn: pick(rec.overage) },
      { key: "extras", labelZh: "附加能力", labelEn: "Key Features", valueZh: pick(rec.extras), valueEn: pick(rec.extras) },
    ];
  }

  if (category === "ai") {
    const isLlm = slug === "openrouter" || slug === "deepinfra";
    return isLlm
      ? [
          { key: "payments", labelZh: "充值与支付", labelEn: "Billing & Pay", valueZh: pick(rec.payments), valueEn: pick(rec.payments) },
          { key: "billing", labelZh: "定价机制", labelEn: "Pricing Model", valueZh: pick(rec.billing), valueEn: pick(rec.billing) },
          { key: "zdr", labelZh: "数据隐私 (ZDR)", labelEn: "Data Privacy", valueZh: pick(rec.zdr), valueEn: pick(rec.zdr) },
          { key: "kyc", labelZh: "使用门槛", labelEn: "Access", valueZh: pick(rec.kyc), valueEn: pick(rec.kyc) },
          { key: "extras", labelZh: "平台能力", labelEn: "Capabilities", valueZh: pick(rec.extras), valueEn: pick(rec.extras) },
        ]
      : [
          { key: "payments", labelZh: "充值与支付", labelEn: "Payments", valueZh: pick(rec.payments), valueEn: pick(rec.payments) },
          { key: "billing", labelZh: "计费粒度", labelEn: "Billing Modes", valueZh: pick(rec.billing), valueEn: pick(rec.billing) },
          { key: "overage", labelZh: "存储与出网", labelEn: "Storage & Egress", valueZh: pick(rec.overage), valueEn: pick(rec.overage) },
          { key: "kyc", labelZh: "使用门槛", labelEn: "Access", valueZh: pick(rec.kyc), valueEn: pick(rec.kyc) },
          { key: "extras", labelZh: "运行环境", labelEn: "Environment", valueZh: pick(rec.extras), valueEn: pick(rec.extras) },
        ];
  }

  if (category === "esim") {
    return [
      { key: "payments", labelZh: "购买与支付", labelEn: "Payments", valueZh: pick(rec.payments), valueEn: pick(rec.payments) },
      { key: "kyc", labelZh: "渠道 / 实名", labelEn: "Channel / eKYC", valueZh: pick(rec.kyc), valueEn: pick(rec.kyc) },
      { key: "hotspot", labelZh: "热点与限速", labelEn: "Hotspot & FUP", valueZh: pick(rec.hotspot), valueEn: pick(rec.hotspot) },
      { key: "extras", labelZh: "套餐特性", labelEn: "Highlights", valueZh: pick(rec.extras), valueEn: pick(rec.extras) },
    ];
  }

  if (slug === "porkbun" || slug === "cloudflare_registrar") {
    return [
      { key: "dnsLock", labelZh: "DNS 限制", labelEn: "DNS Lock-in", valueZh: pick(rec.dnsLock), valueEn: pick(rec.dnsLock) },
      { key: "whois", labelZh: "WHOIS 隐私", labelEn: "WHOIS Privacy", valueZh: pick(rec.whois), valueEn: pick(rec.whois) },
      { key: "emailFwd", labelZh: "邮箱与安全", labelEn: "Email & DNSSEC", valueZh: pick(rec.emailFwd), valueEn: pick(rec.emailFwd) },
      { key: "payments", labelZh: "支付方式", labelEn: "Payments", valueZh: pick(rec.payments), valueEn: pick(rec.payments) },
      { key: "extras", labelZh: "附加说明", labelEn: "Notes", valueZh: pick(rec.extras), valueEn: pick(rec.extras) },
    ];
  }

  return [
    { key: "payments", labelZh: "支付方式", labelEn: "Payments", valueZh: pick(rec.payments), valueEn: pick(rec.payments) },
    { key: "billing", labelZh: "计费方式", labelEn: "Billing", valueZh: pick(rec.billing), valueEn: pick(rec.billing) },
    { key: "overage", labelZh: "出网流量费", labelEn: "Egress Policy", valueZh: pick(rec.overage), valueEn: pick(rec.overage) },
    { key: "extras", labelZh: "核心特性", labelEn: "Features", valueZh: pick(rec.extras), valueEn: pick(rec.extras) },
  ];
}

export function getProviderPolicyValue(slug: string, field: keyof ProviderPolicyRecord, locale: SupportedLocale): string {
  const v = POLICIES[slug]?.[field];
  if (!v) return "—";
  return locale === "zh" ? v[0] : v[1];
}
