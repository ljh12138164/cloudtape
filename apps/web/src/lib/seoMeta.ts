import { localizePath, type SupportedLocale } from "@/i18n/locales";

export interface ProviderSeoMeta {
  name: string;
  category: "vps" | "ai" | "esim" | "cloud";
  websiteUrl: string;
  zhTitle: string;
  zhH1: string;
  zhDesc: string;
  zhGuide: string;
  enTitle: string;
  enH1: string;
  enDesc: string;
  enGuide: string;
}

export const PROVIDER_SEO: Record<string, ProviderSeoMeta> = {
  bandwagonhost: {
    name: "BandwagonHost",
    category: "vps",
    websiteUrl: "https://bwh81.net/vps-hosting.php",
    zhTitle: "搬瓦工 (BandwagonHost) 实时库存与套餐价格 — CN2 GIA 补货查询",
    zhH1: "搬瓦工 (BandwagonHost) 实时库存与价格",
    zhDesc: "实时追踪搬瓦工 BandwagonHost 洛杉矶 DC6/DC9 CN2 GIA、日本软银、香港机房的现货库存、付款周期与美元月折合价。",
    zhGuide: "搬瓦工（BandwagonHost）热门机房包括洛杉矶 DC6 / DC9 CN2 GIA-E、日本大阪软银与香港 CN2 GIA。本页直接同步官方公开目录，区分季付、半年付、年付与现货状态，方便盯紧补货和折合月价。",
    enTitle: "BandwagonHost VPS Stock & Pricing Tracker (CN2 GIA / DC6 / DC9)",
    enH1: "BandwagonHost Live Stock & VPS Pricing",
    enDesc: "Track live BandwagonHost VPS plans, CN2 GIA-E datacenters, billing terms, and real-time availability straight from the official catalog.",
    enGuide: "BandwagonHost publishes KVM VPS plans across Los Angeles (DC6/DC9 CN2 GIA-E), Japan, Hong Kong, and Europe. Prices are stored by native billing period alongside monthly USD equivalents and live availability flags.",
  },
  hetzner_auction: {
    name: "Hetzner Server Auction",
    category: "vps",
    websiteUrl: "https://www.hetzner.com/sb/",
    zhTitle: "Hetzner 拍卖机实时监控 — 欧洲便宜独服 NVMe / ECC 底价与倒计时",
    zhH1: "Hetzner 拍卖机 (Server Auction) 实时现货",
    zhDesc: "每 5 分钟同步 Hetzner Serverbörse 独服拍卖现货，标注含 IPv4 未税欧元月封顶价、NVMe/ECC 配置与下次降价倒计时。",
    zhGuide: "Hetzner 拍卖机（Serverbörse）是欧洲性价比最高的二手物理独服市场，多数机型免一次性安装费，且每小时会按倒计时自动降价。本页价格已计入默认 IPv4（未税），支持按 NVMe 与 ECC 筛选。",
    enTitle: "Hetzner Server Auction Tracker — Live NVMe & ECC Bare-Metal Deals",
    enH1: "Hetzner Server Auction Live Inventory",
    enDesc: "Live Hetzner Serverbörse auction listings updated every 5 minutes with IPv4-inclusive monthly EUR caps, NVMe/ECC specs, and next price-drop timers.",
    enGuide: "Hetzner's Server Auction offers refurbished dedicated servers in Germany (FSN1, NBG1) and Finland (HEL1) with zero setup fee on most units and automatic price-drop timers. Listed EUR caps include default IPv4, excluding VAT.",
  },
  hetzner_dedicated: {
    name: "Hetzner Dedicated",
    category: "vps",
    websiteUrl: "https://www.hetzner.com/dedicated-rootserver/",
    zhTitle: "Hetzner 常规独立服务器价格表 — 德国 / 芬兰物理机月租与安装费",
    zhH1: "Hetzner 常规独立服务器价格表",
    zhDesc: "对照 Hetzner AX / EX / PX / SX 系列常规物理独服的欧元月租、一次性安装费、CPU、ECC 内存与硬盘规格。",
    zhGuide: "与拍卖机不同，Hetzner 常规独服（AX / EX / SX / GPU 系列）为全新标准配置，月租稳定但大多包含一次性安装费。本页把月租与安装费拆开展示，方便估算 12 个月实际持有成本。",
    enTitle: "Hetzner Dedicated Root Server Pricing — Monthly Rent & Setup Fees",
    enH1: "Hetzner Dedicated Server Catalog",
    enDesc: "Compare Hetzner AX, EX, SX, and GPU dedicated root servers with separated monthly EUR rent and one-time setup fees.",
    enGuide: "Hetzner's standard dedicated lines provide new hardware across German and Finnish datacenters with predictable monthly pricing and explicit one-time setup fees. Compare total first-year cost against auction stock before ordering.",
  },
  lightsail: {
    name: "Amazon Lightsail",
    category: "vps",
    websiteUrl: "https://aws.amazon.com/lightsail/pricing/",
    zhTitle: "Amazon Lightsail 云主机小时价与地区对比",
    zhH1: "Amazon Lightsail 套餐价格",
    zhDesc: "按地区比较 Linux、Windows 与仅 IPv6 的 Lightsail 云主机小时价。目录不提供实时库存。",
    zhGuide: "套餐按地区、系统和 IP 类型区分。美元小时价来自 AWS 公开目录，月费上限以 AWS 为准，库存未知。",
    enTitle: "Amazon Lightsail hourly rates by region and OS",
    enH1: "Amazon Lightsail bundle prices",
    enDesc: "Compare regional Linux, Windows and IPv6-only Lightsail rates. The catalog does not report live availability.",
    enGuide: "Compare USD hourly rates by region, operating system and IP type. Check AWS for monthly caps. Availability is unknown.",
  },
  scaleway: {
    name: "Scaleway",
    category: "vps",
    websiteUrl: "https://www.scaleway.com/en/pricing/",
    zhTitle: "Scaleway 云主机与 Elastic Metal 独服价格",
    zhH1: "Scaleway 云主机与独服价格",
    zhDesc: "对比 Scaleway 各可用区的云主机小时价、独服月租和安装费。库存未知。",
    zhGuide: "云主机列出欧元小时价，磁盘和公网 IP 可能另收费。独服月租与安装费分列。目录不提供实时库存。",
    enTitle: "Scaleway Instances and Elastic Metal pricing",
    enH1: "Scaleway instance and bare-metal prices",
    enDesc: "Compare Scaleway hourly rates, monthly rents and setup fees by zone. Availability is unknown.",
    enGuide: "Disks and public IPs may cost extra for hourly instances. Elastic Metal monthly rents and setup fees are listed separately. Availability is unknown.",
  },
  vultr: {
    name: "Vultr",
    category: "vps",
    websiteUrl: "https://www.vultr.com/pricing/",
    zhTitle: "Vultr VPS 价格表与实时库存 — 东京 / 新加坡 / 洛杉矶机房现货",
    zhH1: "Vultr VPS 套餐价格与各机房现货",
    zhDesc: "实时核对 Vultr 常规云主机、高频 AMD/Intel VPS 与裸金属套餐在洛杉矶、纽约、法兰克福、东京、新加坡的月付价与库存。",
    zhGuide: "按 Vultr 公布的机房列表核对云主机和裸金属套餐的区域价格与可用性。",
    enTitle: "Vultr VPS Pricing & Regional Availability (Tokyo, Singapore, US, EU)",
    enH1: "Vultr VPS & Bare-Metal Pricing",
    enDesc: "Live Vultr cloud compute and bare-metal plans cross-checked against regional availability in LAX, EWR, FRA, NRT, and SGP.",
    enGuide: "Check cloud and bare-metal prices against availability across the regions published by Vultr.",
  },
  linode: {
    name: "Akamai Linode",
    category: "vps",
    websiteUrl: "https://www.linode.com/pricing/",
    zhTitle: "Akamai Linode VPS 套餐价格与机房现货 — 美西 / 欧洲 / 东京 / 新加坡",
    zhH1: "Akamai Linode VPS 价格与区域库存",
    zhDesc: "汇总 Akamai Linode Nanode、共享 CPU、独享 CPU 与高内存方案在各核心机房的区域价格与库存。",
    zhGuide: "Akamai Linode 以网络稳定和透明月封顶计费见长，入门 Nanode 1GB 仅 $5/月起。不同机房存在区域价格加成和售罄差异，本页已按机房拆分列出现货与美元月价。",
    enTitle: "Akamai Linode VPS Pricing & Regional Stock (Nanode to Dedicated)",
    enH1: "Akamai Linode VPS Plans & Availability",
    enDesc: "Compare Akamai Linode Shared, Dedicated, and High-Memory VPS plans with regional price overrides and live datacenter stock.",
    enGuide: "Akamai Linode delivers predictable hourly-to-monthly capped VPS plans starting at the $5/mo Nanode tier. Regional price overrides and stock status are polled per datacenter across US, EU, Japan, Singapore, and Australia.",
  },
  ovh_vps: {
    name: "OVHcloud VPS",
    category: "vps",
    websiteUrl: "https://www.ovhcloud.com/fr/vps/",
    zhTitle: "OVHcloud VPS 月租与库存查询，按机房和存储类型比价",
    zhH1: "OVHcloud VPS 月租与库存",
    zhDesc: "查看 OVHcloud 法国站 Linux VPS 的无合约欧元月租、安装费和各机房库存，比较本地与远程存储方案。价格未含增值税。",
    zhGuide: "这里列出 OVHcloud 法国站无合约的 Linux VPS 月租，按欧元计价，未含增值税。官网起价可能要求预付一年。同一型号在同一机房的本地存储和远程存储可分别售罄。",
    enTitle: "OVHcloud VPS Monthly Prices and Stock by Datacenter",
    enH1: "OVHcloud VPS Monthly Prices and Stock",
    enDesc: "Compare OVHcloud France Linux VPS monthly rates, setup fees and stock by datacenter for local and remote storage. Prices are in euros before VAT.",
    enGuide: "These Linux VPS rates are billed monthly in euros without a commitment and exclude VAT. The lowest advertised rate may require a year of prepayment. Local and remote storage can sell out separately in the same datacenter.",
  },
  verda_vps: {
    name: "Verda Cloud CPU",
    category: "vps",
    websiteUrl: "https://verda.com/pricing",
    zhTitle: "Verda Cloud CPU 云主机小时价对比（芬兰 / 美西）",
    zhH1: "Verda Cloud CPU 实例价格",
    zhDesc: "查看 Verda Cloud（原 DataCrunch）AMD EPYC 与 Intel 独享 CPU 实例按机房美元小时价与竞价参考。目录不含实时库存。",
    zhGuide: "Verda Cloud 公开价目覆盖芬兰（FIN-01/02/03）与美西机房的独享 CPU 规格，按小时美元计费，同时提供动态块存储。官方库存接口需要鉴权，本页仅作价目参考，库存状态标为未知。",
    enTitle: "Verda Cloud Dedicated CPU Instance Hourly Rates",
    enH1: "Verda Cloud CPU Instance Pricing",
    enDesc: "Compare Verda Cloud AMD EPYC and Intel dedicated CPU hourly USD rates across Finland and US West locations. Live availability is unknown.",
    enGuide: "Verda Cloud (formerly DataCrunch) publishes hourly USD pricing for dedicated CPU nodes across FIN-01/02/03 and us-southwest-1. Availability endpoints require authentication, so stock is marked unknown.",
  },
  ovh_eco: {
    name: "OVHcloud Eco",
    category: "vps",
    websiteUrl: "https://eco.ovhcloud.com/",
    zhTitle: "OVHcloud Eco 便宜独服库存监控 — Kimsufi / So you Start / Rise 报价",
    zhH1: "OVHcloud Eco 便宜独服现货监控",
    zhDesc: "实时追踪 OVHcloud Eco（Kimsufi、So you Start、Rise）法国、德国、波兰、加拿大机房的未税欧元月价与补货库存。",
    zhGuide: "OVHcloud Eco 合并了 Kimsufi、So you Start 与 Rise 三条低价独立服务器产品线，热门低价机型经常缺货。本页直接同步法国站公开目录的机房级库存标记与未税欧元月价。",
    enTitle: "OVHcloud Eco Dedicated Stock Tracker (Kimsufi / SYS / Rise)",
    enH1: "OVHcloud Eco Bare-Metal Stock & Prices",
    enDesc: "Track live OVHcloud Eco (Kimsufi, So you Start, Rise) dedicated server availability and excl.-VAT EUR monthly pricing per datacenter.",
    enGuide: "OVHcloud Eco groups Kimsufi, So you Start, and Rise budget dedicated servers across France, Germany, Poland, UK, and Canada. Datacenter-level availability transitions are tracked directly from the public FR catalog.",
  },
  openrouter: {
    name: "OpenRouter API",
    category: "ai",
    websiteUrl: "https://openrouter.ai/models",
    zhTitle: "OpenRouter 大模型 API 实时价格表 — 每百万 Token 对比与免费模型",
    zhH1: "OpenRouter 大模型 API 实时报价",
    zhDesc: "按每百万输出 Token 美元单价对比 OpenRouter 480+ 款模型（Claude、GPT、Gemini、DeepSeek、Qwen）价格与上下文长度。",
    zhGuide: "OpenRouter 用一个 API Key 聚合全球 480+ 款闭源与开源大模型。本页把官方按 Token 计费统一换算成每百万输入/输出美元价，并标注上下文窗口长度，方便快速筛出免费模型与性价比主力款。",
    enTitle: "OpenRouter LLM API Pricing Table — USD per 1M Tokens & Free Models",
    enH1: "OpenRouter Model Pricing Comparison",
    enDesc: "Compare 480+ OpenRouter LLM APIs (Claude, GPT, Gemini, DeepSeek, Llama) normalized to USD per 1M input and output tokens.",
    enGuide: "OpenRouter routes 480+ proprietary and open-weight models through one OpenAI-compatible API. Every model is normalized to USD per 1M input/output tokens with context length so you can compare free and production tiers side by side.",
  },
  deepinfra: {
    name: "DeepInfra API",
    category: "ai",
    websiteUrl: "https://deepinfra.com/pricing",
    zhTitle: "DeepInfra 开源大模型 API 价格表 — DeepSeek / Llama / Qwen 每百万 Token 单价",
    zhH1: "DeepInfra 大模型推理 API 报价",
    zhDesc: "实时同步 DeepInfra 公开模型列表，对比 DeepSeek、Qwen、Llama 等开源大模型每百万输入/输出 Token 美元成本。",
    zhGuide: "DeepInfra 主打开源大模型的低价无服务器推理（DeepSeek、Qwen、Llama、Mistral 等），按量计费、无最低消费。本页统一按每百万 Token 美元价呈现，便于和 OpenRouter 横向对比。",
    enTitle: "DeepInfra LLM API Pricing — Open-Weight Models per 1M Tokens",
    enH1: "DeepInfra Serverless Inference Pricing",
    enDesc: "Live DeepInfra public pricing for DeepSeek, Qwen, Llama, and Mistral APIs normalized to USD per 1M tokens.",
    enGuide: "DeepInfra specializes in low-cost serverless inference for open-weight models like DeepSeek, Qwen, and Llama. Pricing is converted from per-token cents into clean USD per 1M input and output tokens.",
  },
  huggingface_router: {
    name: "HuggingFace Router API",
    category: "ai",
    websiteUrl: "https://huggingface.co/docs/inference-providers/",
    zhTitle: "HuggingFace Router 大模型 API 价格表 — 多推理厂商每百万 Token 对比",
    zhH1: "HuggingFace Router 多厂商模型报价",
    zhDesc: "同步 HuggingFace Inference Providers 公开模型接口，对比不同推理厂商的输入/输出与缓存 Token 美元单价、吞吐与延迟。",
    zhGuide: "HuggingFace Inference Providers 将 DeepInfra、Together、Fireworks、Bedrock、CoreWeave 等多家推理服务商接入同一路由。本页按“模型 × 推理商”分列实时每百万 Token 美元价，方便横向选出最划算的开源模型渠道。",
    enTitle: "HuggingFace Router LLM API Pricing",
    enH1: "HuggingFace Router Inference Pricing",
    enDesc: "Compare live USD per 1M token input, output, and cache rates for open-weight models across HuggingFace Inference Providers.",
    enGuide: "HuggingFace Inference Providers routes open-weight models across providers such as DeepInfra, Together, Fireworks, Bedrock, and CoreWeave. Compare live per-1M-token rates, context lengths, and throughput side by side.",
  },
  runpod: {
    name: "RunPod GPU",
    category: "ai",
    websiteUrl: "https://www.runpod.io/pricing",
    zhTitle: "RunPod 云 GPU 按小时价格与库存 — RTX 4090 / A100 / H100 算力租用",
    zhH1: "RunPod 云 GPU 按小时租用报价",
    zhDesc: "实时查询 RunPod 社区云（Community）与安全云（Secure）RTX 4090、L40S、A100、H100 的每小时租金、显存规格和库存状态。",
    zhGuide: "RunPod 分为性价比更高的社区云（Community Cloud）与企业级安全云（Secure Cloud）。租卡时除看每小时裸卡价，建议同时留意显存容量与安全云的存储/出网费用。",
    enTitle: "RunPod Cloud GPU Pricing & Live Stock (RTX 4090, A100, H100)",
    enH1: "RunPod GPU Hourly Pricing & Availability",
    enDesc: "Compare RunPod Community Cloud and Secure Cloud GPU hourly rates, VRAM specs, and real-time stock status.",
    enGuide: "RunPod splits GPU capacity between budget-friendly Community Cloud and Tier-3/4 Secure Cloud. Compare hourly USD rates, VRAM capacity, and live availability across RTX 4090, L40S, A100, and H100 cards.",
  },
  shadeform: {
    name: "Shadeform Multi-Cloud GPU",
    category: "ai",
    websiteUrl: "https://www.shadeform.ai/",
    zhTitle: "Shadeform 13 家云 GPU 算力比价 — H100 / A100 / 4090 按小时现货",
    zhH1: "Shadeform 多云 GPU 实时比价",
    zhDesc: "一键横向对比 Shadeform 聚合的 13 家海外算力云（Lambda、Nebius、Crusoe 等）的 GPU 型号、显存、机房库存与时租价。",
    zhGuide: "Shadeform 聚合了 13 家海外专业算力云的公开目录与机房实时余量，特别适合比较 H100、H200、A100、L40S 等中高端显卡在不同云厂商的按小时地板价。",
    enTitle: "Shadeform Multi-Cloud GPU Price Comparison (13 GPU Clouds Live)",
    enH1: "Shadeform Multi-Cloud GPU Pricing",
    enDesc: "Compare live on-demand GPU hourly rates and regional availability across 13 specialized GPU clouds aggregated by Shadeform.",
    enGuide: "Shadeform aggregates live GPU instance pricing and datacenter stock across 13 specialized GPU clouds, making it easy to benchmark H100, A100, L40S, and RTX hourly floors in one place.",
  },
  verda_gpu: {
    name: "Verda Cloud GPU",
    category: "ai",
    websiteUrl: "https://verda.com/pricing",
    zhTitle: "Verda Cloud GPU 算力价格表 — GB300 / B200 / H200 / H100 时租",
    zhH1: "Verda Cloud GPU 算力报价",
    zhDesc: "同步 Verda Cloud 公开算力目录，对比 GB300、B200、H200、H100、A100、L40S 在芬兰与美西机房的按需与 Spot 小时价。库存未知。",
    zhGuide: "Verda Cloud（原 DataCrunch）提供欧洲与美西数据中心的单卡及多卡 GPU 实例。本页按官方公开价目列出各机房按需美元时租与单卡折算价；因库存查询需鉴权，库存状态标为未知。",
    enTitle: "Verda Cloud GPU Hourly Pricing (H200 & H100)",
    enH1: "Verda Cloud GPU Instance Pricing",
    enDesc: "Compare Verda Cloud on-demand hourly USD rates for GB300, B200, H200, H100, A100, and L40S GPUs across EU and US datacenters. Availability unknown.",
    enGuide: "Verda Cloud (formerly DataCrunch) publishes on-demand and spot hourly USD rates for single- and multi-GPU clusters in Finland and US West. Live stock endpoints require API auth, so availability is shown as unknown.",
  },
  vast_ai: {
    name: "Vast.ai GPU Market",
    category: "ai",
    websiteUrl: "https://cloud.vast.ai/",
    zhTitle: "Vast.ai 云 GPU 实时现货底价 — 4090 / 5090 / H100 时租",
    zhH1: "Vast.ai 认证 GPU 实时现货底价",
    zhDesc: "每 20 分钟同步 Vast.ai 认证高可靠节点（≥98%）的 RTX 4090/5090、L40S、A100、H100、H200、B200 实时按需小时地板价。",
    zhGuide: "Vast.ai 是全球分布式 GPU 算力市场。为避免廉价低稳定节点干扰，本页仅筛选平台认证且可靠性 ≥98% 的在线现货，并按「显卡型号 × 卡数 × 国家」聚合实时最低时租价。",
    enTitle: "Vast.ai Verified GPU Hourly Floors (4090, 5090, H100)",
    enH1: "Vast.ai Live Verified GPU Pricing",
    enDesc: "Live hourly on-demand floors on Vast.ai across verified (>=98% reliability) RTX 4090, RTX 5090, L40S, A100, H100, H200, and B200 hosts.",
    enGuide: "Vast.ai is a global GPU marketplace. CloudTape filters strictly for platform-verified, rentable hosts with >=98% reliability and aggregates the lowest live hourly floor per GPU model, card count, and country.",
  },
  esimaccess: {
    name: "eSIM Access Global",
    category: "esim",
    websiteUrl: "https://app.esimaccess.com/public/current-price",
    zhTitle: "eSIM Access 全球出境流量包比价 — 3,200+ 国家地区按 GB 单价",
    zhH1: "eSIM Access 全球流量 eSIM 价目表",
    zhDesc: "收录 eSIM Access 公开接口 3,200+ 款全球、区域与单国出境流量套餐，按每 GB 成本与有效期快速筛高性价比流量包。",
    zhGuide: "eSIM Access 面向全球 100+ 国家和地区提供按天/按流量计费的纯数据 eSIM，价格普遍低于零售消费级 App。选购前请确认手机为无锁且支持 eSIM，并留意各套餐的有效天数。",
    enTitle: "eSIM Access Global Data Plan Pricing — 3,200+ Country & Regional eSIMs",
    enH1: "eSIM Access Global eSIM Pricing",
    enDesc: "Compare 3,200+ country and regional travel data eSIM plans from eSIM Access ranked by price per GB and validity days.",
    enGuide: "eSIM Access lists wholesale-grade travel data plans across 100+ destinations. Compare total price, USD per GB, and validity period across single-country and multi-country regional packs.",
  },
  airalo: {
    name: "Airalo eSIM",
    category: "esim",
    websiteUrl: "https://www.airalo.com/",
    zhTitle: "Airalo 出境旅行 eSIM 套餐价格表 — 日本 / 香港 / 新加坡 / 美国流量包",
    zhH1: "Airalo 热门目的地 eSIM 套餐价格",
    zhDesc: "汇总 Airalo 日本、新加坡、香港、美国、欧洲等热门出行目的地的公开 eSIM 流量包美元价、天数与每 GB 成本。",
    zhGuide: "Airalo 是全球覆盖最广的消费级旅行 eSIM 平台之一，开卡流程成熟、即买即扫码激活。本页按每 GB 单价与有效期整理热门目的地套餐，方便和 eSIM Access 直接比价。",
    enTitle: "Airalo Travel eSIM Pricing — Japan, Singapore, HK, US & Europe Plans",
    enH1: "Airalo Popular Destination eSIM Pricing",
    enDesc: "Compare official Airalo travel eSIM data packs across Japan, Singapore, Hong Kong, US, and Europe by GB cost and validity.",
    enGuide: "Airalo offers beginner-friendly travel eSIM packs with instant QR activation across popular destinations. Compare price per GB and validity days side by side with wholesale eSIM catalogs.",
  },
  porkbun: {
    name: "Porkbun Domains",
    category: "cloud",
    websiteUrl: "https://porkbun.com/products/domains",
    zhTitle: "Porkbun 域名注册与续费价格表 — .com / .net / .dev / .ai 全后缀比价",
    zhH1: "Porkbun 域名注册、续费与转入价格",
    zhDesc: "透明列出 Porkbun 600+ 标准 ICANN 域名的首年注册价、第二年续费价与转入价（已剔除 Handshake 域名），防续费刺客。",
    zhGuide: "买域名最容易踩的坑是「首年白菜价、次年续费翻倍」。Porkbun 长期以低溢价续费和免费 WHOIS 隐私保护著称；本页已过滤非标准 Handshake 后缀，同时展示注册、续费和转入三项价格。",
    enTitle: "Porkbun Domain Registration & Renewal Prices (.com, .dev, .ai TLDs)",
    enH1: "Porkbun ICANN Domain Pricing",
    enDesc: "Check live Porkbun registration, renewal, and transfer prices for 600+ standard ICANN TLDs with Handshake domains excluded.",
    enGuide: "Avoid first-year promo traps by checking renewal pricing upfront. Porkbun is widely favored for near-wholesale renewal rates and free WHOIS privacy across 600+ standard ICANN TLDs.",
  },
  cloudflare_registrar: {
    name: "Cloudflare Registrar",
    category: "cloud",
    websiteUrl: "https://www.cloudflare.com/products/registrar/",
    zhTitle: "Cloudflare Registrar 域名成本价表 — .com / .dev / .ai 零溢价续费",
    zhH1: "Cloudflare Registrar 域名成本价与续费表",
    zhDesc: "同步 Cloudflare Registrar 430+ 标准后缀的零加价注册与续费价格，与 Porkbun 并排对比 3 年持有总成本。",
    zhGuide: "Cloudflare Registrar 按注册局批发成本价收费、不赚差价（需托管在 Cloudflare DNS 下），特别适合长期持有的 .com / .net / .dev / .ai 域名，和 Porkbun 放在一起能一眼看出 3 年总成本谁更低。",
    enTitle: "Cloudflare Registrar At-Cost Domain Pricing (.com, .dev, .ai Renewal)",
    enH1: "Cloudflare Registrar Wholesale Domain Prices",
    enDesc: "Compare at-cost ICANN domain registration, renewal, and 3-year total cost on Cloudflare Registrar side by side with Porkbun.",
    enGuide: "Cloudflare Registrar passes registry wholesale pricing through with zero markup (requires Cloudflare DNS). Compare 3-year total cost against Porkbun before registering or transferring.",
  },
  linode_infra: {
    name: "Akamai Linode Infra",
    category: "cloud",
    websiteUrl: "https://www.linode.com/pricing/",
    zhTitle: "Akamai Linode 托管数据库、对象存储与块存储价格表",
    zhH1: "Akamai Linode 云存储与托管数据库报价",
    zhDesc: "汇总 Akamai Linode 托管 PostgreSQL / MySQL 数据库集群、S3 兼容对象存储与 NVMe 块存储的公开美元月价。",
    zhGuide: "面向中小型项目的一站式云基础组件：包含托管 PostgreSQL / MySQL、S3 兼容对象存储和块存储卷。本页按节点规格列出月价，方便与自建数据库或 Cloudflare R2 做成本核算。",
    enTitle: "Akamai Linode Managed Databases, Object Storage & Block Volume Pricing",
    enH1: "Akamai Linode Cloud Infrastructure Pricing",
    enDesc: "Live public pricing for Akamai Linode Managed PostgreSQL/MySQL databases, S3-compatible Object Storage, and Block Volumes.",
    enGuide: "Compare Akamai Linode managed database clusters, S3-compatible Object Storage tiers, and block volumes in USD to estimate baseline infrastructure cost alongside compute.",
  },
  cloudflare_infra: {
    name: "Cloudflare R2 & D1",
    category: "cloud",
    websiteUrl: "https://developers.cloudflare.com/r2/pricing/",
    zhTitle: "Cloudflare R2 对象存储与 D1 数据库免费额度与收费标准",
    zhH1: "Cloudflare R2 与 D1 免费额度及单价",
    zhDesc: "直接同步 Cloudflare 官方定价文档，清晰标注 R2 零出网流量费存储单价、10GB 免费额度与 D1 SQLite 读写计费标准。",
    zhGuide: "Cloudflare R2 对象存储主打「零出网流量费（$0 Egress）」加每月 10 GB 免费额度，D1 则提供边缘 SQLite 数据库的免费读写额度。对个人项目和静态/图片站非常省流量钱。",
    enTitle: "Cloudflare R2 Object Storage & D1 Database Pricing & Free Tiers",
    enH1: "Cloudflare R2 & D1 Pricing Overview",
    enDesc: "Official Cloudflare R2 zero-egress storage rates, 10 GB free tier, and D1 serverless SQLite pricing tracked from Cloudflare docs.",
    enGuide: "Cloudflare R2 eliminates egress bandwidth fees with a 10 GB/mo free tier, while D1 delivers serverless SQLite at the edge with generous daily read/write allowances.",
  },
};

interface RegionSeoMeta {
  zhTitle: string;
  zhH1: string;
  zhDesc: string;
  zhGuide: string;
  enTitle: string;
  enH1: string;
  enDesc: string;
  enGuide: string;
}

const REGION_SEO: Record<string, RegionSeoMeta> = {
  jp: {
    zhTitle: "日本 VPS 推荐与实时比价 — 东京 / 大阪现货月付底价与日本 eSIM",
    zhH1: "日本机房实时比价（东京 / 大阪）",
    zhDesc: "横向对比日本东京、大阪机房当前有货的 VPS（Vultr、Linode、搬瓦工）与日本出境流量 eSIM，按美元月价与每 GB 单价排序。",
    zhGuide: "日本东京与大阪机房距国内较近，普通路由延迟多在 60–110ms，软银与 CN2 优化线路在晚高峰表现更稳。本页汇总当前有货的日本 VPS 与出境 eSIM 套餐，方便直接按预算和单价对比。",
    enTitle: "Japan VPS & eSIM Price Comparison — In-Stock Tokyo & Osaka Plans",
    enH1: "Japan Cloud, VPS & eSIM Pricing (Tokyo / Osaka)",
    enDesc: "Compare live in-stock VPS plans in Tokyo and Osaka across Vultr, Linode, and BandwagonHost alongside Japan travel eSIMs.",
    enGuide: "Tokyo (NRT) and Osaka datacenters offer low-latency APAC connectivity for East Asia traffic. Compare verified in-stock VPS plans and Japan travel eSIM data packs sorted by price.",
  },
  sg: {
    zhTitle: "新加坡 VPS 推荐与实时比价 — 东南亚低延迟云主机与新加坡 eSIM",
    zhH1: "新加坡机房实时比价（SGP）",
    zhDesc: "查新加坡机房当前有货的便宜 VPS（Vultr、Linode、搬瓦工）与新加坡出境流量 eSIM，实时同步原币报价和现货状态。",
    zhGuide: "新加坡是东南亚出海与华南访客的热门节点，跨区互联带宽充足，但热门低价机型在 Vultr / Linode 上时常紧俏。本页只展示核验有货的新加坡节点与流量包，省去逐家点开查库存的麻烦。",
    enTitle: "Singapore VPS & eSIM Price Comparison — Live In-Stock APAC Plans",
    enH1: "Singapore Cloud, VPS & eSIM Pricing",
    enDesc: "Compare live in-stock Singapore VPS plans from Vultr, Linode, and BandwagonHost plus Singapore data eSIM packs.",
    enGuide: "Singapore (SGP / ap-south) serves as the primary Southeast Asia hub with strong regional peering. Browse verified in-stock VPS tiers and Singapore eSIM plans in one table.",
  },
  hk: {
    zhTitle: "香港 VPS 推荐与出境 eSIM 比价 — 实时库存与流量单价对比",
    zhH1: "香港节点实时比价（VPS 与 eSIM）",
    zhDesc: "实时查看香港机房有货的 VPS（含搬瓦工香港 CN2 GIA）及香港出境/落地流量 eSIM，标清月折合价与规格。",
    zhGuide: "香港机房往返内地延迟最低（华南常在 15–40ms），但优质直连带宽成本显著高于美西和欧洲；同时香港落地 eSIM 也是热门选择。本页把当前在售的香港 VPS 与 eSIM 统一按价格排好。",
    enTitle: "Hong Kong VPS & Travel eSIM Pricing — Live In-Stock Comparison",
    enH1: "Hong Kong VPS & eSIM Pricing",
    enDesc: "Compare live in-stock Hong Kong VPS instances and Hong Kong travel eSIM data plans sorted from lowest price.",
    enGuide: "Hong Kong delivers ultra-low latency into Greater China and East Asia, though premium direct bandwidth carries higher monthly pricing. Compare in-stock Hong Kong VPS and eSIM options below.",
  },
  "us-west": {
    zhTitle: "美西 VPS 推荐与实时比价 — 洛杉矶 / 圣何塞 CN2 GIA 现货底价",
    zhH1: "美西机房实时比价（洛杉矶 / 圣何塞）",
    zhDesc: "对比美西洛杉矶、圣何塞等机房当前有货的便宜 VPS（搬瓦工 DC6/DC9、Vultr LAX、Linode US-West）与北美算力报价。",
    zhGuide: "洛杉矶和圣何塞是国内访问北美延迟最低的入口（优化线路约 130–160ms），也是搬瓦工 CN2 GIA-E（DC6 / DC9）和主流入门 VPS 的核心聚集地，适合建站与跨境业务。",
    enTitle: "US West VPS Price Comparison — Los Angeles & San Jose In-Stock Deals",
    enH1: "US West VPS & Cloud Pricing (LAX / SJC)",
    enDesc: "Compare in-stock US West VPS plans in Los Angeles, Fremont, and San Jose across Vultr, Linode, and BandwagonHost.",
    enGuide: "US West (Los Angeles, San Jose, Fremont) bridges trans-Pacific and West Coast workloads with deep inventory across Vultr, Linode, and BandwagonHost CN2 GIA-E datacenters.",
  },
  "us-east": {
    zhTitle: "美东与加拿大 VPS / 独服比价 — 纽约 / 弗吉尼亚 / 蒙特利尔现货",
    zhH1: "美东与加拿大机房实时比价",
    zhDesc: "汇总纽约、新泽西、弗吉尼亚与加拿大蒙特利尔当前有货的 VPS、OVH Eco 独服及按小时云 GPU 报价。",
    zhGuide: "美东与加拿大节点面向北美本土用户和跨大西洋业务，除了 Vultr EWR、Linode US-East 常规云主机，还能选到 OVHcloud 加拿大（BHS）的便宜物理独服与低价算力卡。",
    enTitle: "US East & Canada VPS / Dedicated Comparison — Live In-Stock Pricing",
    enH1: "US East & Canada VPS, Dedicated & GPU Pricing",
    enDesc: "Compare live in-stock VPS, OVH Eco Canada dedicated servers, and cloud GPUs in New York, Virginia, and Montreal.",
    enGuide: "US East and Canada datacenters power North American and transatlantic workloads, combining Vultr/Linode cloud instances with budget OVHcloud Eco dedicated servers in Beauharnois (BHS).",
  },
  eu: {
    zhTitle: "欧洲 VPS 与便宜独服实时比价 — 德国法兰克福 / 芬兰 / 法国现货",
    zhH1: "欧洲机房实时比价（德国 / 芬兰 / 法国）",
    zhDesc: "对比德国法兰克福、法尔肯施泰因、芬兰赫尔辛基与法国机房的 Hetzner 拍卖机、OVH Eco 独服、Vultr 和 Linode 现货。",
    zhGuide: "欧洲是全球物理独服性价比天花板——Hetzner 德国/芬兰拍卖机与 OVHcloud 法国 Eco 独服常能以每月 €25–€45 买到大内存 NVMe 物理机，适合欧洲业务、大盘存储与虚拟化自建。",
    enTitle: "Europe VPS & Cheap Dedicated Server Comparison (Germany, Finland, France)",
    enH1: "Europe VPS & Bare-Metal Pricing (DE / FI / FR)",
    enDesc: "Compare live European VPS and budget dedicated servers across Hetzner Germany/Finland auctions, OVHcloud Eco France, Vultr FRA, and Linode EU.",
    enGuide: "Europe offers unmatched bare-metal price-to-performance via Hetzner (FSN1, NBG1, HEL1) and OVHcloud Eco (GRA, RBX, SBG) alongside major Frankfurt cloud VPS regions.",
  },
  au: {
    zhTitle: "澳大利亚 VPS 与出境 eSIM 实时比价 — 悉尼机房现货",
    zhH1: "澳大利亚机房实时比价（悉尼）",
    zhDesc: "对比悉尼机房当前有货的 VPS（Akamai Linode）与澳大利亚旅行流量 eSIM，按美元原币价和每 GB 单价排序。",
    zhGuide: "澳大利亚（悉尼）节点覆盖大洋洲本地访客与澳新业务，同时本页汇总 Airalo 与 eSIM Access 的澳洲流量包，可按渠道区分查看。",
    enTitle: "Australia VPS & Travel eSIM Price Comparison — Sydney In-Stock Plans",
    enH1: "Australia Cloud, VPS & eSIM Pricing (Sydney)",
    enDesc: "Compare live in-stock Sydney VPS plans and Australia travel eSIM data packs sorted by price and $/GB.",
    enGuide: "Sydney (ap-southeast) serves Oceania workloads with low local latency. Compare verified in-stock VPS plans and Australia travel eSIM packs below.",
  },
};

// CI builds against the previous API version, which may not list new providers yet.
export function getProviderOptions(live: { slug: string; name: string; category: string }[]) {
  const options = new Map(live.map(({ slug, name, category }) => [slug, { slug, name, category }]));
  for (const [slug, { name, category }] of Object.entries(PROVIDER_SEO)) {
    if (!options.has(slug)) options.set(slug, { slug, name, category });
  }
  return Array.from(options.values());
}

export function getProviderSeo(slug: string) {
  return PROVIDER_SEO[slug] || null;
}

export function getRegionSeo(region: string) {
  return REGION_SEO[region] || null;
}

export function buildBreadcrumbJsonLd(
  siteOrigin: string,
  items: Array<{ name: string; path?: string }>,
  locale: SupportedLocale,
) {
  const origin = siteOrigin.replace(/\/+$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      ...(item.path ? { item: `${origin}${localizePath(item.path, locale)}` } : {}),
    })),
  };
}
