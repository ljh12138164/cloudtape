import type { SupportedLocale } from "@/i18n/locales";
import type { OfferDTO } from "./api";

export interface CollectionCopy {
  title: string;
  subtitle: string;
  badge: string;
  seoTitle?: string;
}

export interface CollectionDef {
  slug: string;
  category: "vps" | "ai" | "esim" | "cloud";
  endpoint: string;
  radarQuery: string;
  filterKey?: "nvme_ecc" | "asia_vps" | "llm_api" | "spot_gpu" | "asia_esim" | "bwh_cn2" | "cheap_domains";
  copy: Record<SupportedLocale, CollectionCopy>;
}

export const CURATED_COLLECTIONS: readonly CollectionDef[] = [
  {
    slug: "budget-vps-under-5",
    category: "vps",
    endpoint: "/api/v1/offers?category=vps&stock=in_stock&max_usd=5.5&exclude_ipv6=1&group_sku=1&sort=price_asc&limit=60",
    radarQuery: "market=vps&max_usd=5.5&no_ipv6=1",
    copy: {
      zh: {
        title: "月付 $5 以内含 IPv4 便宜 VPS 推荐",
        seoTitle: "月付 $5 以内便宜 VPS 推荐与实时库存 — Vultr / Linode（含公网 IPv4）",
        subtitle: "筛出当前有货、含公网 IPv4 的月付 5 美元左右入门云主机，已按机型合并重复机房并排除纯 IPv6 陷阱。",
        badge: "入门 VPS",
      },
      en: {
        title: "Cheap In-Stock VPS Under $5/mo (IPv4 Included)",
        seoTitle: "Best Cheap VPS Under $5/mo (Live Stock, IPv4) — Linode & Vultr",
        subtitle: "Verified entry-level cloud VPS plans with public IPv4 in stock across Linode and Vultr, deduplicated by SKU.",
        badge: "Budget VPS",
      },
      ja: { title: "月額 $5 以下の在庫あり VPS（IPv4 付）", subtitle: "Linode・Vultr などの IPv4 付き低価格帯クラウド VPS をモデル単位で一覧化。", badge: "格安 VPS" },
      ko: { title: "월 $5 이하 재고 VPS 모음 (IPv4 포함)", subtitle: "Linode, Vultr의 IPv4 포함 입문용 저가 VPS를 모델별로 정리했습니다.", badge: "실속 VPS" },
      es: { title: "VPS en stock por menos de $5/mes (con IPv4)", subtitle: "Planes VPS económicos con IPv4 disponibles ahora en Linode y Vultr.", badge: "VPS Económico" },
      de: { title: "Verfügbare VPS unter 5 $/Monat (inkl. IPv4)", subtitle: "Günstige Cloud-VPS mit IPv4 und bestätigtem Bestand bei Linode und Vultr.", badge: "Budget-VPS" },
    },
  },
  {
    slug: "bandwagonhost-cn2-gia",
    category: "vps",
    endpoint: "/api/v1/offers?category=vps&provider=bandwagonhost&stock=in_stock&group_sku=1&sort=price_asc&limit=120",
    radarQuery: "market=vps&provider=bandwagonhost",
    filterKey: "bwh_cn2",
    copy: {
      zh: {
        title: "搬瓦工 CN2 GIA 与高性价比现货套餐",
        seoTitle: "搬瓦工补货监控与 CN2 GIA 现货套餐价格 — 洛杉矶 / 日本 / 香港",
        subtitle: "直接同步搬瓦工官方目录（bwh81 直连），挑出当前有货的 CN2 GIA-E、日本软银与入门 KVM 方案。",
        badge: "搬瓦工现货",
      },
      en: {
        title: "BandwagonHost CN2 GIA & In-Stock Plans",
        seoTitle: "BandwagonHost Stock Tracker — Live CN2 GIA-E & KVM VPS Plans",
        subtitle: "Live in-stock BandwagonHost CN2 GIA-E, Japan, Hong Kong, and KVM VPS offers sorted by monthly cost.",
        badge: "BWH CN2 GIA",
      },
      ja: { title: "BandwagonHost CN2 GIA・在庫ありプラン", subtitle: "BandwagonHost 公式カタログから在庫ありの CN2 GIA / KVM プランを抽出。", badge: "BWH 在庫" },
      ko: { title: "BandwagonHost CN2 GIA 재고 플랜", subtitle: "BandwagonHost 공식 카탈로그의 재고 있는 CN2 GIA 및 KVM VPS 목록입니다.", badge: "BWH 재고" },
      es: { title: "Planes BandwagonHost CN2 GIA en stock", subtitle: "Ofertas en stock de BandwagonHost CN2 GIA-E y KVM ordenadas por precio mensual.", badge: "BWH CN2 GIA" },
      de: { title: "BandwagonHost CN2 GIA & verfügbare Tarife", subtitle: "Aktuell verfügbare BandwagonHost CN2 GIA-E und KVM-VPS nach Monatspreis.", badge: "BWH Bestand" },
    },
  },
  {
    slug: "japan-singapore-vps",
    category: "vps",
    endpoint: "/api/v1/offers?category=vps&region=jp,sg,hk&stock=in_stock&group_sku=1&sort=price_asc&limit=120",
    radarQuery: "market=vps&region=jp",
    filterKey: "asia_vps",
    copy: {
      zh: {
        title: "日本 / 新加坡 / 香港现货 VPS 推荐",
        seoTitle: "日本 / 新加坡 / 香港便宜 VPS 推荐与实时比价 — 亚太低延迟机房",
        subtitle: "东京、大阪、新加坡、香港机房当前有货的 VPS，直接对照月价、内存和机房位置。",
        badge: "亚太机房",
      },
      en: {
        title: "Asia-Pacific In-Stock VPS (Japan / Singapore / HK)",
        seoTitle: "Best Japan, Singapore & Hong Kong VPS Comparison (Live Stock)",
        subtitle: "Low-latency Japan, Singapore, and Hong Kong VPS nodes verified in stock right now.",
        badge: "APAC Nodes",
      },
      ja: { title: "日本・シンガポール・香港 在庫あり VPS", subtitle: "東京・大阪・シンガポール・香港リージョンの在庫あり VPS を横断比較。", badge: "アジア拠点" },
      ko: { title: "일본·싱가포르·홍콩 재고 VPS", subtitle: "도쿄, 오사카, 싱가포르, 홍콩 리전의 저지연 VPS 재고를 한눈에 비교합니다.", badge: "아시아 리전" },
      es: { title: "VPS en stock en Japón, Singapur y Hong Kong", subtitle: "Nodos de baja latencia en Asia-Pacífico verificados con stock real.", badge: "Nodos APAC" },
      de: { title: "Verfügbare VPS in Japan, Singapur & Hongkong", subtitle: "Asien-Pazifik-VPS mit geringer Latenz und aktuellem Bestand im Vergleich.", badge: "APAC-Nodes" },
    },
  },
  {
    slug: "nvme-ecc-auctions",
    category: "vps",
    endpoint: "/api/v1/auctions?limit=150",
    radarQuery: "category=vps&provider=hetzner_auction",
    filterKey: "nvme_ecc",
    copy: {
      zh: {
        title: "Hetzner 拍卖机：NVMe + ECC 独服现货",
        seoTitle: "Hetzner 拍卖机推荐：带 NVMe 固态与 ECC 内存的欧洲便宜独服",
        subtitle: "只看 Hetzner 拍卖场里同时配了 NVMe 固态盘和 ECC 内存的现货机器，含 IPv4 未税月价。",
        badge: "独服拍卖",
      },
      en: {
        title: "Hetzner Dedicated Auctions with NVMe + ECC RAM",
        seoTitle: "Hetzner Server Auction NVMe + ECC Deals — Live Bare-Metal Tracker",
        subtitle: "Live Hetzner Server Auction bare-metal machines equipped with both NVMe SSDs and ECC memory.",
        badge: "NVMe + ECC",
      },
      ja: { title: "NVMe + ECC 対応の専用サーバオークション", subtitle: "Hetzner オークションから NVMe SSD と ECC メモリ両搭載の現物を抽出。", badge: "NVMe + ECC" },
      ko: { title: "NVMe + ECC 탑재 단독서버 경매", subtitle: "Hetzner 경매 서버 중 NVMe SSD와 ECC 메모리를 모두 갖춘 매물만 모았습니다.", badge: "NVMe + ECC" },
      es: { title: "Subastas de dedicados con NVMe y ECC", subtitle: "Servidores físicos Hetzner en subasta con almacenamiento NVMe y memoria ECC.", badge: "NVMe + ECC" },
      de: { title: "Dedicated-Börse mit NVMe & ECC-RAM", subtitle: "Aktuelle Hetzner-Börsenserver mit NVMe-SSDs und ECC-Arbeitsspeicher.", badge: "NVMe + ECC" },
    },
  },
  {
    slug: "low-cost-llm-apis",
    category: "ai",
    endpoint: "/api/v1/offers?category=ai&sub_category=llm-api&stock=in_stock&sort=output_asc&limit=120",
    radarQuery: "market=llm",
    filterKey: "llm_api",
    copy: {
      zh: {
        title: "大模型 API 价格对比与免费档排行",
        seoTitle: "大模型 API 价格对比 — OpenRouter / DeepInfra 每百万 Token 底价排行",
        subtitle: "把 OpenRouter 和 DeepInfra 的纯文本对话模型折算到每百万输出 Token 美元价，过滤非文本计费噪音。",
        badge: "大模型 API",
      },
      en: {
        title: "Lowest-Cost & Free LLM Inference APIs",
        seoTitle: "LLM API Pricing Comparison — Cheapest & Free Models per 1M Tokens",
        subtitle: "Public OpenRouter and DeepInfra text LLM models normalized to USD per 1M output tokens.",
        badge: "LLM API",
      },
      ja: { title: "低価格 LLM 推論 API ランキング", subtitle: "OpenRouter と DeepInfra の公開モデルを100万出力トークン単価で横並び比較。", badge: "LLM API" },
      ko: { title: "저비용 LLM 추론 API 순위", subtitle: "OpenRouter와 DeepInfra 공개 모델을 100만 출력 토큰 단가로 정규화했습니다.", badge: "LLM API" },
      es: { title: "APIs de inferencia LLM más económicas", subtitle: "Modelos públicos de OpenRouter y DeepInfra ordenados por USD por millón de tokens.", badge: "LLM API" },
      de: { title: "Günstigste LLM-Inferenz-APIs", subtitle: "Öffentliche Modelle bei OpenRouter und DeepInfra normiert auf USD pro 1M Output-Tokens.", badge: "LLM API" },
    },
  },
  {
    slug: "spot-gpu-under-1",
    category: "ai",
    endpoint: "/api/v1/offers?category=ai&sub_category=gpu-cloud&stock=in_stock&max_usd=1.2&sort=price_asc&limit=120",
    radarQuery: "market=gpu&max_usd=1.2",
    filterKey: "spot_gpu",
    copy: {
      zh: {
        title: "每小时 $1.20 以内按需云 GPU 租用",
        seoTitle: "便宜云 GPU 算力租用比价 — 每小时 $1.20 以内 RTX 4090 / L4 按需现货",
        subtitle: "从 RunPod 和 Shadeform 聚合的 13 家算力云里，挑出每小时 1.2 美元以内当前可开的按需 GPU。",
        badge: "平价 GPU",
      },
      en: {
        title: "On-Demand Cloud GPUs Under $1.20/hr (Live Stock)",
        seoTitle: "Cheapest On-Demand Cloud GPU Pricing Under $1.20/hr — RunPod & 13 Clouds",
        subtitle: "Verified on-demand GPU instances under $1.20/hr available right now across RunPod and Shadeform.",
        badge: "Cloud GPU",
      },
      ja: { title: "時給 $1.20 以下の在庫ありオンデマンド GPU", subtitle: "RunPod と Shadeform（13社横断）から今すぐ借りられる低単価 GPU を抽出。", badge: "GPU 時給" },
      ko: { title: "시간당 $1.20 이하 재고 온디맨드 GPU", subtitle: "RunPod와 Shadeform 13개 GPU 클라우드에서 바로 쓸 수 있는 가성비 GPU 목록.", badge: "클라우드 GPU" },
      es: { title: "GPUs cloud bajo demanda por menos de $1.20/h", subtitle: "Instancias GPU bajo demanda disponibles ahora en RunPod y Shadeform.", badge: "GPU Cloud" },
      de: { title: "On-Demand Cloud-GPUs unter 1,20 $/Std.", subtitle: "Sofort buchbare On-Demand GPU-Instanzen bei RunPod und Shadeform.", badge: "Cloud-GPU" },
    },
  },
  {
    slug: "asia-travel-esim",
    category: "esim",
    endpoint: "/api/v1/offers?category=esim&stock=in_stock&min_data_gb=1&sort=unit_asc&limit=120",
    radarQuery: "market=esim&q=Japan",
    filterKey: "asia_esim",
    copy: {
      zh: {
        title: "日本 / 新加坡 / 香港出境 eSIM 流量比价",
        seoTitle: "日本 / 香港 / 新加坡出境 eSIM 推荐与每 GB 流量比价",
        subtitle: "按每 GB 单价排好日本、新加坡、香港的出境流量包，对照 Airalo 与 eSIM Access 有效期和总价。",
        badge: "出境 eSIM",
      },
      en: {
        title: "Best Value Japan, Singapore & HK Travel eSIMs",
        seoTitle: "Best Japan, Singapore & Hong Kong eSIM Comparison (Price per GB)",
        subtitle: "Travel data eSIM plans for Japan, Singapore, and Hong Kong ranked by USD per GB.",
        badge: "Travel eSIM",
      },
      ja: { title: "日本・シンガポール・香港 高コスパ eSIM", subtitle: "GB 単価順に並べたアジア主要渡航先向け eSIM プラン。", badge: "海外 eSIM" },
      ko: { title: "일본·싱가포르·홍콩 가성비 eSIM", subtitle: "GB당 단가 순으로 정렬한 일본, 싱가포르, 홍콩 여행용 데이터 eSIM.", badge: "여행 eSIM" },
      es: { title: "eSIM económicas para Japón, Singapur y HK", subtitle: "Planes de datos para Asia-Pacífico ordenados por precio por GB.", badge: "eSIM Viaje" },
      de: { title: "Preiswerte eSIMs für Japan, Singapur & HK", subtitle: "Reise-Datenpakete für Japan, Singapur und Hongkong sortiert nach Preis pro GB.", badge: "Reise-eSIM" },
    },
  },
  {
    slug: "cheap-domain-renewals",
    category: "cloud",
    endpoint: "/api/v1/offers?category=cloud&sub_category=domain&stock=in_stock&sort=renewal_asc&limit=120",
    radarQuery: "market=domains",
    filterKey: "cheap_domains",
    copy: {
      zh: {
        title: "主流域名注册与续费底价排行",
        seoTitle: "域名续费比价：Porkbun vs Cloudflare Registrar .com / .dev / .ai 底价",
        subtitle: "横向对比 Porkbun 与 Cloudflare Registrar 标准后缀的首年注册价、续费价和 3 年总成本，防续费暴涨。",
        badge: "域名续费",
      },
      en: {
        title: "Cheapest Domain Registration & Renewal Rates",
        seoTitle: "Domain Renewal Price Comparison — Porkbun vs Cloudflare Registrar",
        subtitle: "Compare transparent ICANN domain registration, renewal, and 3-year total cost across Porkbun and Cloudflare Registrar.",
        badge: "Domains",
      },
      ja: { title: "ドメイン登録・更新の最安価格一覧", subtitle: "Porkbun と Cloudflare Registrar の標準 ICANN ドメイン登録・更新・3年総額を透明に比較。", badge: "ドメイン" },
      ko: { title: "도메인 등록·갱신 최저가 비교", subtitle: "첫해 할인 함정 없이 Porkbun과 Cloudflare Registrar의 등록·갱신·3년 총비용을 비교합니다.", badge: "도메인" },
      es: { title: "Dominios con renovación más económica", subtitle: "Precios reales de registro, renovación y total a 3 años en Porkbun y Cloudflare Registrar.", badge: "Dominios" },
      de: { title: "Günstige Domain-Registrierung & Verlängerung", subtitle: "Transparente ICANN-Domainpreise & 3-Jahres-Gesamtkosten bei Porkbun und Cloudflare Registrar.", badge: "Domains" },
    },
  },
];

export const ALL_COLLECTION_SLUGS = CURATED_COLLECTIONS.map((c) => c.slug);

export function getCollectionBySlug(slug: string): CollectionDef | undefined {
  return CURATED_COLLECTIONS.find((c) => c.slug === slug);
}

export function applyCollectionFilter(col: CollectionDef, items: OfferDTO[]): OfferDTO[] {
  switch (col.filterKey) {
    case "asia_vps":
      return items.filter((o) => ["jp", "sg", "hk"].includes(o.region)).slice(0, 60);
    case "bwh_cn2": {
      const cn2 = items.filter((o) =>
        (o.tags || []).includes("cn2-gia") || /gia|cn2|hk|osaka|tokyo|dc6|dc9/i.test(`${o.title} ${o.datacenter}`),
      );
      return (cn2.length >= 8 ? cn2 : items).slice(0, 60);
    }
    case "nvme_ecc":
      return items.filter((o) => Boolean(o.specs?.has_nvme) && Boolean(o.specs?.ecc)).slice(0, 60);
    case "llm_api":
      return items.filter((o) => o.sub_category === "llm-api").slice(0, 60);
    case "spot_gpu":
      return items.filter((o) => o.sub_category !== "llm-api").slice(0, 60);
    case "asia_esim":
      return items.filter((o) => ["jp", "sg", "hk"].includes(o.region)).slice(0, 60);
    case "cheap_domains":
      return items.filter((o) => o.sub_category === "domain").slice(0, 60);
    default:
      return items.slice(0, 60);
  }
}
