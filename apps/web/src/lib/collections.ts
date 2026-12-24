import type { SupportedLocale } from "@/i18n/locales";
import type { OfferDTO } from "./api";

export interface CollectionCopy {
  title: string;
  subtitle: string;
  badge: string;
}

export interface CollectionDef {
  slug: string;
  category: "vps" | "ai" | "esim" | "cloud";
  endpoint: string;
  radarQuery: string;
  filterKey?: "nvme_ecc" | "asia_vps" | "llm_api" | "spot_gpu" | "asia_esim";
  copy: Record<SupportedLocale, CollectionCopy>;
}

export const CURATED_COLLECTIONS: readonly CollectionDef[] = [
  {
    slug: "budget-vps-under-5",
    category: "vps",
    endpoint: "/api/v1/offers?category=vps&stock=in_stock&max_usd=5.5&sort=price_asc&limit=60",
    radarQuery: "category=vps&max_usd=5.5",
    copy: {
      zh: { title: "月付 $5 以内现货 VPS", subtitle: "筛出 Linode、Vultr、搬瓦工等目前有货的入门低价云主机，按月付成本从低到高排。", badge: "入门 VPS" },
      en: { title: "Budget In-Stock VPS Under $5/mo", subtitle: "Verified entry-level cloud VPS plans currently in stock across Linode, Vultr, and BandwagonHost.", badge: "Budget VPS" },
      ja: { title: "月額 $5 以下の在庫あり VPS", subtitle: "Linode・Vultr・BandwagonHost などの低価格帯クラウド VPS を月額順に一覧化。", badge: "格安 VPS" },
      ko: { title: "월 $5 이하 재고 VPS 모음", subtitle: "Linode, Vultr, BandwagonHost의 입문용 저가 VPS를 가격순으로 정리했습니다.", badge: "실속 VPS" },
      es: { title: "VPS en stock por menos de $5/mes", subtitle: "Planes VPS económicos disponibles ahora en Linode, Vultr y BandwagonHost.", badge: "VPS Económico" },
      de: { title: "Verfügbare VPS unter 5 $/Monat", subtitle: "Günstige Cloud-VPS mit bestätigtem Bestand bei Linode, Vultr und BandwagonHost.", badge: "Budget-VPS" },
    },
  },
  {
    slug: "japan-singapore-vps",
    category: "vps",
    endpoint: "/api/v1/offers?category=vps&stock=in_stock&sort=price_asc&limit=120",
    radarQuery: "category=vps&region=jp",
    filterKey: "asia_vps",
    copy: {
      zh: { title: "日本 / 新加坡 / 香港现货 VPS", subtitle: "汇总亚太近源机房（东京、大阪、新加坡、香港）当前在售云主机，方便对比月价与配置。", badge: "亚太节点" },
      en: { title: "Asia-Pacific In-Stock VPS (JP / SG / HK)", subtitle: "Low-latency Japan, Singapore, and Hong Kong VPS nodes verified in stock right now.", badge: "APAC Nodes" },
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
      zh: { title: "带 NVMe + ECC 内存的独服拍卖", subtitle: "直接过滤 Hetzner 拍卖场里同时配齐 NVMe 固态盘与 ECC 纠错内存的现货物理机。", badge: "物理机拍卖" },
      en: { title: "Dedicated Auctions with NVMe + ECC RAM", subtitle: "Live Hetzner Server Auction bare-metal machines equipped with both NVMe SSDs and ECC memory.", badge: "NVMe + ECC" },
      ja: { title: "NVMe + ECC 対応の専用サーバオークション", subtitle: "Hetzner オークションから NVMe SSD と ECC メモリ両搭載の現物を抽出。", badge: "NVMe + ECC" },
      ko: { title: "NVMe + ECC 탑재 단독서버 경매", subtitle: "Hetzner 경매 서버 중 NVMe SSD와 ECC 메모리를 모두 갖춘 매물만 모았습니다.", badge: "NVMe + ECC" },
      es: { title: "Subastas de dedicados con NVMe y ECC", subtitle: "Servidores físicos Hetzner en subasta con almacenamiento NVMe y memoria ECC.", badge: "NVMe + ECC" },
      de: { title: "Dedicated-Börse mit NVMe & ECC-RAM", subtitle: "Aktuelle Hetzner-Börsenserver mit NVMe-SSDs und ECC-Arbeitsspeicher.", badge: "NVMe + ECC" },
    },
  },
  {
    slug: "low-cost-llm-apis",
    category: "ai",
    endpoint: "/api/v1/offers?category=ai&stock=in_stock&sort=price_asc&limit=120",
    radarQuery: "category=ai",
    filterKey: "llm_api",
    copy: {
      zh: { title: "低价大模型推理 API 排行", subtitle: "把 OpenRouter 与 DeepInfra 的公开模型统一折算到每百万输出 Token 美元价，一眼看清免费档和地板价。", badge: "LLM API" },
      en: { title: "Lowest-Cost LLM Inference APIs", subtitle: "Public OpenRouter and DeepInfra models normalized to USD per 1M output tokens.", badge: "LLM API" },
      ja: { title: "低価格 LLM 推論 API ランキング", subtitle: "OpenRouter と DeepInfra の公開モデルを100万出力トークン単価で横並び比較。", badge: "LLM API" },
      ko: { title: "저비용 LLM 추론 API 순위", subtitle: "OpenRouter와 DeepInfra 공개 모델을 100만 출력 토큰 단가로 정규화했습니다.", badge: "LLM API" },
      es: { title: "APIs de inferencia LLM más económicas", subtitle: "Modelos públicos de OpenRouter y DeepInfra ordenados por USD por millón de tokens.", badge: "LLM API" },
      de: { title: "Günstigste LLM-Inferenz-APIs", subtitle: "Öffentliche Modelle bei OpenRouter und DeepInfra normiert auf USD pro 1M Output-Tokens.", badge: "LLM API" },
    },
  },
  {
    slug: "spot-gpu-under-1",
    category: "ai",
    endpoint: "/api/v1/offers?category=ai&stock=in_stock&max_usd=1.2&sort=price_asc&limit=120",
    radarQuery: "category=ai&max_usd=1.2",
    filterKey: "spot_gpu",
    copy: {
      zh: { title: "每小时 $1 左右现货云 GPU", subtitle: "聚合 RunPod 与 Shadeform 13 家算力云，筛出每小时 1.2 美元以内当前可开的显卡实例。", badge: "平价 GPU" },
      en: { title: "In-Stock Cloud GPUs Under $1.20/hr", subtitle: "On-demand GPU instances available right now across RunPod and Shadeform's 13-cloud catalog.", badge: "Cloud GPU" },
      ja: { title: "時給 $1.20 以下の在庫ありクラウド GPU", subtitle: "RunPod と Shadeform（13社横断）から今すぐ借りられる低単価 GPU を抽出。", badge: "GPU 時給" },
      ko: { title: "시간당 $1.20 이하 재고 클라우드 GPU", subtitle: "RunPod와 Shadeform 13개 GPU 클라우드에서 바로 쓸 수 있는 가성비 GPU 목록.", badge: "클라우드 GPU" },
      es: { title: "GPUs cloud en stock por menos de $1.20/h", subtitle: "Instancias GPU disponibles ahora en RunPod y el agregador multicloud Shadeform.", badge: "GPU Cloud" },
      de: { title: "Verfügbare Cloud-GPUs unter 1,20 $/Std.", subtitle: "Sofort buchbare GPU-Instanzen bei RunPod und Shadeform (13 Clouds).", badge: "Cloud-GPU" },
    },
  },
  {
    slug: "asia-travel-esim",
    category: "esim",
    endpoint: "/api/v1/offers?category=esim&stock=in_stock&sort=unit_asc&limit=120",
    radarQuery: "category=esim&region=jp",
    filterKey: "asia_esim",
    copy: {
      zh: { title: "日新港高性价比流量 eSIM", subtitle: "按每 GB 成本排序对比日本、新加坡、香港热门出境流量包，看清有效期与落地 IP 提示。", badge: "出境 eSIM" },
      en: { title: "Best Value Japan, Singapore & HK eSIMs", subtitle: "Travel data eSIM plans for Japan, Singapore, and Hong Kong ranked by USD per GB.", badge: "Travel eSIM" },
      ja: { title: "日本・シンガポール・香港 高コスパ eSIM", subtitle: "GB 単価順に並べたアジア主要渡航先向け eSIM プラン。", badge: "海外 eSIM" },
      ko: { title: "일본·싱가포르·홍콩 가성비 eSIM", subtitle: "GB당 단가 순으로 정렬한 일본, 싱가포르, 홍콩 여행용 데이터 eSIM.", badge: "여행 eSIM" },
      es: { title: "eSIM económicas para Japón, Singapur y HK", subtitle: "Planes de datos para Asia-Pacífico ordenados por precio por GB.", badge: "eSIM Viaje" },
      de: { title: "Preiswerte eSIMs für Japan, Singapur & HK", subtitle: "Reise-Datenpakete für Japan, Singapur und Hongkong sortiert nach Preis pro GB.", badge: "Reise-eSIM" },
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
    case "nvme_ecc":
      return items.filter((o) => Boolean(o.specs?.has_nvme) && Boolean(o.specs?.ecc)).slice(0, 60);
    case "llm_api":
      return items.filter((o) => o.sub_category === "llm-api").slice(0, 60);
    case "spot_gpu":
      return items.filter((o) => o.sub_category !== "llm-api").slice(0, 60);
    case "asia_esim":
      return items.filter((o) => ["jp", "sg", "hk"].includes(o.region)).slice(0, 60);
    default:
      return items.slice(0, 60);
  }
}
