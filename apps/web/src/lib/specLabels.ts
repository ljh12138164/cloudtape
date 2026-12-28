import type { SupportedLocale } from "@/i18n/locales";
import type { OfferDTO } from "@/lib/api";

const ZH_SPEC_LABELS: Record<string, string> = {
  vcpu: "CPU 核数",
  cpu: "处理器型号",
  cpu_cores: "物理核心数",
  cpu_threads: "CPU 线程数",
  ram_gb: "内存 (GB)",
  ram_raw: "内存规格",
  ecc: "ECC 纠错内存",
  disk_gb: "硬盘 (GB)",
  disk_count: "硬盘数量",
  disk_summary: "硬盘配置",
  has_nvme: "NVMe 固态盘",
  specials: "硬件特性",
  features: "套餐特性",
  bandwidth_gb: "月流量 (GB)",
  bandwidth_mbps: "端口带宽 (Mbps)",
  port_speed_mbps: "端口速率 (Mbps)",
  traffic: "流量说明",
  transfer_raw: "流量额度",
  has_ipv4: "含公网 IPv4",
  ipv6_only: "仅 IPv6 (无 IPv4)",
  route: "网络线路",
  sku_count: "同机型变体数",
  sku_dcs: "有货机房",
  sku_cycles: "可选周期",
  direct_source: "直连来源重叠",
  is_free: "免费限速档",
  channel_type: "销售渠道",
  hourly_usd: "小时单价 (USD)",
  hourly_eur: "小时单价 (EUR)",
  price_usd: "美元折算价",
  fixed_price: "一口价",
  reduce_next_s: "下次降价 (秒)",
  auction_id: "拍卖编号",
  product_id: "商品编号",
  plan_id: "方案代码",
  plan_code: "方案代码",
  class: "实例类型",
  city: "所在城市",
  datacenter_name: "机房名称",
  raw_avail: "机房原始状态",
  subsidiary: "结算区",
  invoice_type: "计费方式",
  gpu: "GPU 显卡",
  gpu_type: "显卡型号",
  num_gpus: "显卡数量",
  vram_gb: "显存 (GB)",
  interconnect: "互联总线",
  cloud: "底层算力云",
  avail_regions: "有货机房",
  community_price: "社区云时租 ($)",
  secure_price: "安全云时租 ($)",
  spot_price: "Spot 竞价最低 ($)",
  ondemand_price: "按需最低 ($)",
  stock_label: "库存等级",
  model_id: "模型 ID",
  context_length: "上下文窗口",
  max_output_tokens: "最大输出 Token",
  modality: "支持模态",
  input_modalities: "输入模态",
  input_per_1m: "输入单价 ($/1M)",
  output_per_1m: "输出单价 ($/1M)",
  cache_read_1m: "缓存读取 ($/1M)",
  cache_write_1m: "缓存写入 ($/1M)",
  blended_per_1m: "3:1 综合单价 ($/1M)",
  supports_reasoning: "深度思考 (Reasoning)",
  supports_tools: "函数调用 (Tools)",
  supports_json: "结构化输出 (JSON)",
  is_open_weight: "开源权重",
  quantization: "量化精度",
  package_code: "套餐代码",
  country_code: "国家/地区码",
  location: "适用目的地",
  data_gb: "流量 (GB)",
  data_label: "流量规格",
  days: "有效天数",
  cost_per_gb: "每 GB 单价 ($)",
  sms: "支持短信",
  reloadable: "支持续充 (Top-Up)",
  kyc_required: "需实名 (eKYC)",
  activation_policy: "激活计时",
  fup: "公平使用限速 (FUP)",
  ip_route: "IP 落地",
  speed: "速率说明",
  operators: "合作运营商",
  is_unlimited: "不限量套餐",
  tld: "域名后缀",
  registration: "首年注册 ($)",
  renewal: "次年续费 ($)",
  transfer: "转入价格 ($)",
  tco_3yr: "3 年总成本 ($)",
  special_type: "后缀类别",
  updated_at: "价格更新日期",
  engine: "数据库引擎",
  nodes: "节点数量",
  free_tier: "免费额度",
  egress_fee: "出网流量费",
  per_tb_monthly: "每 TB 月存储 ($)",
};

const EN_SPEC_LABELS: Record<string, string> = {
  vcpu: "vCPU",
  cpu: "CPU",
  cpu_cores: "Physical Cores",
  cpu_threads: "CPU Threads",
  ram_gb: "RAM (GB)",
  ram_raw: "RAM Spec",
  ecc: "ECC Memory",
  disk_gb: "Disk (GB)",
  disk_count: "Disk Count",
  disk_summary: "Storage",
  has_nvme: "NVMe SSD",
  specials: "Hardware Features",
  features: "Plan Features",
  bandwidth_gb: "Bandwidth (GB)",
  bandwidth_mbps: "Port (Mbps)",
  port_speed_mbps: "Port Speed (Mbps)",
  traffic: "Traffic",
  transfer_raw: "Transfer Allowance",
  has_ipv4: "Public IPv4",
  ipv6_only: "IPv6-Only (No IPv4)",
  route: "Network Route",
  sku_count: "Variants Grouped",
  sku_dcs: "In-Stock Datacenters",
  sku_cycles: "Billing Cycles",
  direct_source: "Direct Source Overlap",
  is_free: "Free Tier",
  channel_type: "Channel Type",
  hourly_usd: "Hourly (USD)",
  hourly_eur: "Hourly (EUR)",
  price_usd: "USD Equivalent",
  fixed_price: "Fixed Price",
  reduce_next_s: "Next Drop (sec)",
  auction_id: "Auction ID",
  product_id: "Product ID",
  plan_id: "Plan ID",
  plan_code: "Plan Code",
  class: "Instance Class",
  city: "City",
  datacenter_name: "Datacenter",
  raw_avail: "Raw Availability",
  subsidiary: "Subsidiary",
  invoice_type: "Billing Type",
  gpu: "GPU",
  gpu_type: "GPU Model",
  num_gpus: "GPU Count",
  vram_gb: "VRAM (GB)",
  interconnect: "Interconnect",
  cloud: "Cloud Provider",
  avail_regions: "Available Regions",
  community_price: "Community ($/hr)",
  secure_price: "Secure ($/hr)",
  spot_price: "Spot Min ($/hr)",
  ondemand_price: "On-Demand ($/hr)",
  stock_label: "Stock Level",
  model_id: "Model ID",
  context_length: "Context Window",
  max_output_tokens: "Max Output Tokens",
  modality: "Modality",
  input_modalities: "Input Modalities",
  input_per_1m: "Input ($/1M)",
  output_per_1m: "Output ($/1M)",
  cache_read_1m: "Cache Read ($/1M)",
  cache_write_1m: "Cache Write ($/1M)",
  blended_per_1m: "3:1 Blended ($/1M)",
  supports_reasoning: "Reasoning",
  supports_tools: "Tool Calling",
  supports_json: "Structured JSON",
  is_open_weight: "Open Weight",
  quantization: "Quantization",
  package_code: "Package Code",
  country_code: "Country Code",
  location: "Destination",
  data_gb: "Data (GB)",
  data_label: "Data Pack",
  days: "Validity (Days)",
  cost_per_gb: "Cost per GB ($)",
  sms: "SMS Included",
  reloadable: "Top-Up / Reloadable",
  kyc_required: "eKYC Required",
  activation_policy: "Activation Policy",
  fup: "Fair Use Policy",
  ip_route: "IP Route",
  speed: "Speed",
  operators: "Carriers",
  is_unlimited: "Unlimited",
  tld: "TLD",
  registration: "Registration ($/yr)",
  renewal: "Renewal ($/yr)",
  transfer: "Transfer ($)",
  tco_3yr: "3-Year Total ($)",
  special_type: "TLD Category",
  updated_at: "Updated",
  engine: "Engine",
  nodes: "Nodes",
  free_tier: "Free Tier",
  egress_fee: "Egress Fee",
  per_tb_monthly: "Per TB Monthly ($)",
};

const BOOL_LABELS: Record<SupportedLocale, [string, string]> = {
  zh: ["是", "否"],
  en: ["Yes", "No"],
  ja: ["はい", "いいえ"],
  ko: ["예", "아니오"],
  es: ["Sí", "No"],
  de: ["Ja", "Nein"],
};

const LOCALE_SPEC_OVERRIDES: Partial<Record<SupportedLocale, Record<string, string>>> = {
  ja: {
    vcpu: "vCPU",
    cpu: "CPU",
    cpu_cores: "物理コア",
    ram_gb: "メモリ (GB)",
    ecc: "ECC メモリ",
    disk_gb: "ストレージ (GB)",
    disk_summary: "ストレージ構成",
    has_nvme: "NVMe SSD",
    bandwidth_gb: "転送量 (GB)",
    bandwidth_mbps: "帯域 (Mbps)",
    port_speed_mbps: "ポート速度 (Mbps)",
    has_ipv4: "IPv4 込み",
    ipv6_only: "IPv6 専用",
    route: "回線経路",
    sku_dcs: "在庫拠点",
    sku_cycles: "請求周期",
    hourly_usd: "時間単価 (USD)",
    hourly_eur: "時間単価 (EUR)",
    context_length: "コンテキスト長",
    max_output_tokens: "最大出力トークン",
    input_per_1m: "入力 ($/1M)",
    output_per_1m: "出力 ($/1M)",
    blended_per_1m: "3:1 平均 ($/1M)",
    cache_read_1m: "キャッシュ読込 ($/1M)",
    is_open_weight: "オープンウェイト",
    data_gb: "データ量 (GB)",
    days: "有効日数",
    cost_per_gb: "GB 単価 ($)",
    operators: "キャリア",
    registration: "初年度登録 ($)",
    renewal: "更新料 ($/年)",
    transfer: "移管 ($)",
    tco_3yr: "3年総額 ($)",
    free_tier: "無料枠",
    egress_fee: "転送料",
    features: "プラン機能",
  },
  ko: {
    vcpu: "vCPU",
    cpu: "CPU",
    cpu_cores: "물리 코어",
    ram_gb: "메모리 (GB)",
    ecc: "ECC 메모리",
    disk_gb: "디스크 (GB)",
    disk_summary: "스토리지",
    has_nvme: "NVMe SSD",
    bandwidth_gb: "월 트래픽 (GB)",
    bandwidth_mbps: "대역폭 (Mbps)",
    port_speed_mbps: "포트 속도 (Mbps)",
    has_ipv4: "IPv4 포함",
    features: "플랜 기능",
    ipv6_only: "IPv6 전용",
    route: "네트워크 회선",
    sku_dcs: "재고 리전",
    sku_cycles: "결제 주기",
    hourly_usd: "시간당 (USD)",
    hourly_eur: "시간당 (EUR)",
    context_length: "컨텍스트 길이",
    max_output_tokens: "최대 출력 토큰",
    input_per_1m: "입력 ($/1M)",
    output_per_1m: "출력 ($/1M)",
    blended_per_1m: "3:1 평균 ($/1M)",
    cache_read_1m: "캐시 읽기 ($/1M)",
    is_open_weight: "오픈 가중치",
    data_gb: "데이터 (GB)",
    days: "유효 기간(일)",
    cost_per_gb: "GB당 단가 ($)",
    operators: "통신사",
    registration: "첫해 등록 ($)",
    renewal: "갱신가 ($/년)",
    transfer: "이전 ($)",
    tco_3yr: "3년 총액 ($)",
    free_tier: "무료 한도",
    egress_fee: "아웃바운드 비용",
  },
  es: {
    cpu_cores: "Núcleos físicos",
    ram_gb: "RAM (GB)",
    ecc: "Memoria ECC",
    disk_gb: "Disco (GB)",
    disk_summary: "Almacenamiento",
    has_nvme: "SSD NVMe",
    bandwidth_gb: "Tráfico (GB)",
    bandwidth_mbps: "Ancho de banda (Mbps)",
    port_speed_mbps: "Velocidad puerto (Mbps)",
    has_ipv4: "IPv4 pública",
    ipv6_only: "Solo IPv6",
    route: "Ruta de red",
    sku_dcs: "Centros en stock",
    sku_cycles: "Ciclos de pago",
    hourly_usd: "Por hora (USD)",
    hourly_eur: "Por hora (EUR)",
    context_length: "Contexto",
    max_output_tokens: "Máx. tokens salida",
    input_per_1m: "Entrada ($/1M)",
    output_per_1m: "Salida ($/1M)",
    blended_per_1m: "Media 3:1 ($/1M)",
    cache_read_1m: "Lectura caché ($/1M)",
    is_open_weight: "Pesos abiertos",
    data_gb: "Datos (GB)",
    days: "Validez (días)",
    cost_per_gb: "Coste por GB ($)",
    operators: "Operadores",
    registration: "Registro ($/año)",
    renewal: "Renovación ($/año)",
    transfer: "Transferencia ($)",
    tco_3yr: "Total 3 años ($)",
    free_tier: "Capa gratuita",
    egress_fee: "Salida",
  },
  de: {
    cpu_cores: "Physische Kerne",
    ram_gb: "RAM (GB)",
    ecc: "ECC-Speicher",
    disk_gb: "Speicher (GB)",
    disk_summary: "Speicher",
    has_nvme: "NVMe-SSD",
    bandwidth_gb: "Traffic (GB)",
    bandwidth_mbps: "Bandbreite (Mbps)",
    port_speed_mbps: "Port-Speed (Mbps)",
    has_ipv4: "Öffentliche IPv4",
    ipv6_only: "Nur IPv6",
    route: "Netzwerkroute",
    sku_dcs: "Verfügbare RZs",
    sku_cycles: "Laufzeiten",
    hourly_usd: "Stundensatz (USD)",
    hourly_eur: "Stundensatz (EUR)",
    context_length: "Kontextfenster",
    max_output_tokens: "Max. Output-Tokens",
    input_per_1m: "Input ($/1M)",
    output_per_1m: "Output ($/1M)",
    blended_per_1m: "3:1 Schnitt ($/1M)",
    cache_read_1m: "Cache-Lese ($/1M)",
    is_open_weight: "Open Weight",
    data_gb: "Datenvolumen (GB)",
    days: "Laufzeit (Tage)",
    cost_per_gb: "Preis pro GB ($)",
    operators: "Mobilfunknetze",
    registration: "Registrierung ($/Jahr)",
    renewal: "Verlängerung ($/Jahr)",
    transfer: "Transfer ($)",
    tco_3yr: "3-Jahres-Summe ($)",
    free_tier: "Free-Tier",
    egress_fee: "Egress-Gebühr",
  },
};

function getSpecLabelMap(locale: SupportedLocale): Record<string, string> {
  if (locale === "zh") return ZH_SPEC_LABELS;
  const ov = LOCALE_SPEC_OVERRIDES[locale];
  return ov ? { ...EN_SPEC_LABELS, ...ov } : EN_SPEC_LABELS;
}

export function formatSpecKey(key: string, locale: SupportedLocale): string {
  const map = getSpecLabelMap(locale);
  return map[key] || key.replace(/_/g, " ");
}

export function formatSpecValue(key: string, val: unknown, locale: SupportedLocale): string {
  if (val === undefined || val === null || val === "") return "—";
  if ((key === "hourly_usd" || key === "hourly_eur") && typeof val === "number") {
    return `${key === "hourly_eur" ? "€" : "$"}${Number(val.toFixed(6))}`;
  }
  if (typeof val === "boolean") {
    const pair = BOOL_LABELS[locale] || BOOL_LABELS.en;
    return val ? pair[0] : pair[1];
  }
  if (Array.isArray(val)) return val.join(", ");
  if ((key === "context_length" || key === "max_output_tokens") && typeof val === "number" && val >= 1000) {
    return `${Math.round(val / 1000)}K tokens`;
  }
  if (
    ["registration", "renewal", "transfer", "tco_3yr", "input_per_1m", "output_per_1m", "cache_read_1m", "cache_write_1m", "blended_per_1m", "cost_per_gb", "community_price", "secure_price", "spot_price", "ondemand_price", "price_usd"].includes(key) &&
    typeof val === "number"
  ) {
    return `$${val < 0.01 && val > 0 ? val.toFixed(4) : val.toFixed(2)}`;
  }
  return String(val);
}

/**
 * Convert an amount in `currency` to approximate CNY using MetaDTO.fx_rates (which stores rate_to_usd, e.g. CNY ≈ 0.138, EUR ≈ 1.08).
 */
export function toApproxCNY(amount: number, currency: string, fxRates?: Record<string, number>): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const cur = (currency || "USD").toUpperCase();
  if (cur === "CNY") return amount;
  const cnyToUsd = fxRates?.CNY && fxRates.CNY > 0 ? fxRates.CNY : 1 / 7.25;
  const curToUsd = cur === "USD" ? 1 : fxRates?.[cur] && fxRates[cur] > 0 ? fxRates[cur] : cur === "EUR" ? 1.08 : null;
  if (!curToUsd) return null;
  return (amount * curToUsd) / cnyToUsd;
}

export function formatCNY(cny: number): string {
  if (cny < 0.1) return `¥${cny.toFixed(3)}`;
  if (cny < 10) return `¥${cny.toFixed(2)}`;
  return `¥${cny.toFixed(1)}`;
}

const DC_LABELS: Record<string, [string, string]> = {
  EWR: ["美国·纽约", "New Jersey"],
  LAX: ["美国·洛杉矶", "Los Angeles"],
  NRT: ["日本·东京", "Tokyo"],
  SGP: ["新加坡", "Singapore"],
  FRA: ["德国·法兰克福", "Frankfurt"],
  FSN1: ["德国·法尔肯施泰因", "Falkenstein"],
  NBG1: ["德国·纽伦堡", "Nuremberg"],
  HEL1: ["芬兰·赫尔辛基", "Helsinki"],
  GRA: ["法国·格拉沃利讷", "Gravelines"],
  RBX: ["法国·鲁贝", "Roubaix"],
  SBG: ["法国·斯特拉斯堡", "Strasbourg"],
  BHS: ["加拿大·博阿努瓦", "Beauharnois"],
  WAW: ["波兰·华沙", "Warsaw"],
  LON: ["英国·伦敦", "London"],
  "US-WEST": ["美国·美西", "US West"],
  "US-EAST": ["美国·美东", "US East"],
  "EU-CENTRAL": ["德国·法兰克福", "Frankfurt"],
  "AP-NORTHEAST": ["日本·东京", "Tokyo"],
  "AP-SOUTH": ["新加坡", "Singapore"],
  "AP-SOUTHEAST": ["澳大利亚·悉尼", "Sydney"],
  USCA_6: ["美国·洛杉矶 CN2 GIA", "LA CN2 GIA"],
  USCA_9: ["美国·洛杉矶 CN2 GIA", "LA CN2 GIA"],
  USCA_2: ["美国·洛杉矶", "Los Angeles"],
  USCA_FMT: ["美国·弗里蒙特", "Fremont"],
  USNY_6: ["美国·纽约", "New York"],
  JPOS_1: ["日本·大阪", "Osaka"],
  JPTY_1: ["日本·东京", "Tokyo"],
  HKHK_8: ["中国香港", "Hong Kong"],
  EUNL_9: ["荷兰·阿姆斯特丹", "Amsterdam"],
  EUNL_2: ["荷兰·阿姆斯特丹", "Amsterdam"],
  CABC_1: ["加拿大·温哥华", "Vancouver"],
};

export function formatDatacenter(dc: string, fallbackRegion: string, locale: SupportedLocale): string {
  const raw = (dc || "").trim();
  if (!raw) return fallbackRegion;
  const upper = raw.toUpperCase();
  const baseCode = upper.split("-DC")[0]!;
  const hit = DC_LABELS[upper] || DC_LABELS[baseCode];
  if (hit) {
    const label = locale === "zh" ? hit[0] : hit[1];
    return `${label} (${raw})`;
  }
  return raw;
}

export function formatBandwidth(gb?: number, mbps?: number, locale?: SupportedLocale): string {
  const parts: string[] = [];
  if (typeof gb === "number" && gb > 0) {
    parts.push(gb >= 1000 ? `${+(gb / 1000).toFixed(1)} TB` : `${Math.round(gb)} GB`);
  }
  if (typeof mbps === "number" && mbps > 0) {
    parts.push(mbps >= 1000 ? `${+(mbps / 1000).toFixed(1)} Gbps` : `${mbps} Mbps`);
  }
  if (!parts.length) return "";
  return locale === "zh" ? parts.join(" · ") : parts.join(" · ");
}

const UPDATED_PREFIX: Record<SupportedLocale, string> = {
  zh: "更新于",
  en: "Updated",
  ja: "更新",
  ko: "업데이트",
  es: "Actualizado",
  de: "Stand",
};

/**
 * Format an ISO timestamp into a clean human-readable local update stamp (e.g. "更新于 12-25 21:18").
 */
export function formatUpdatedAt(iso?: string | null, locale: SupportedLocale = "en"): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${UPDATED_PREFIX[locale] || UPDATED_PREFIX.en} ${stamp}`;
}

export function latestIso(timestamps: Array<string | undefined | null>): string {
  let best = 0;
  let bestIso = "";
  for (const ts of timestamps) {
    if (!ts) continue;
    const ms = Date.parse(ts);
    if (!Number.isNaN(ms) && ms > best) {
      best = ms;
      bestIso = ts;
    }
  }
  return bestIso;
}

const DESC_COPY: Record<
  SupportedLocale,
  {
    sep: string;
    vcpu: string;
    cores: string;
    ram: string;
    ecc: string;
    nvme: string;
    ipv6Only: string;
    ipv4: string;
    setup: string;
    highlights: string;
  }
> = {
  zh: { sep: " · ", vcpu: "核 vCPU", cores: "核物理 CPU", ram: "GB 内存", ecc: "ECC", nvme: "NVMe", ipv6Only: "仅 IPv6（无公网 IPv4）", ipv4: "含公网 IPv4", setup: "含一次性安装费", highlights: "特性：" },
  en: { sep: " · ", vcpu: " vCPU", cores: " Cores", ram: " GB RAM", ecc: "ECC", nvme: "NVMe", ipv6Only: "IPv6-only (no IPv4)", ipv4: "Public IPv4 included", setup: "One-time setup fee applies", highlights: "Features: " },
  ja: { sep: " · ", vcpu: " vCPU", cores: " コア", ram: " GB RAM", ecc: "ECC", nvme: "NVMe", ipv6Only: "IPv6専用（IPv4なし）", ipv4: "IPv4込み", setup: "初期費用あり", highlights: "機能: " },
  ko: { sep: " · ", vcpu: " vCPU", cores: " 코어", ram: " GB RAM", ecc: "ECC", nvme: "NVMe", ipv6Only: "IPv6 전용(IPv4 없음)", ipv4: "공인 IPv4 포함", setup: "초기 설치비 별도", highlights: "특징: " },
  es: { sep: " · ", vcpu: " vCPU", cores: " núcleos", ram: " GB RAM", ecc: "ECC", nvme: "NVMe", ipv6Only: "Solo IPv6 (sin IPv4)", ipv4: "IPv4 público incluido", setup: "Aplica tarifa de instalación", highlights: "Características: " },
  de: { sep: " · ", vcpu: " vCPU", cores: " Kerne", ram: " GB RAM", ecc: "ECC", nvme: "NVMe", ipv6Only: "Nur IPv6 (kein IPv4)", ipv4: "Öffentliche IPv4 inkl.", setup: "Einrichtungsgebühr fällt an", highlights: "Merkmale: " },
};

export function buildOfferRowSubtitle(offer: OfferDTO, locale: SupportedLocale): string {
  const s = (offer.specs || {}) as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof s.cpu === "string" && s.cpu.trim()) {
    const cpu = s.cpu.trim();
    if (!offer.title.toLowerCase().includes(cpu.toLowerCase().slice(0, 12))) {
      parts.push(cpu.slice(0, 32));
    }
  }
  if (typeof s.datacenter_name === "string" && s.datacenter_name.trim()) {
    parts.push(s.datacenter_name.trim().slice(0, 28));
  }
  if (Array.isArray(s.specials) && s.specials.length > 0) {
    parts.push(s.specials.slice(0, 3).map(String).join(" / "));
  } else if (Array.isArray(s.features) && s.features.length > 0) {
    parts.push(s.features.slice(0, 2).map(String).join(" · "));
  }
  if (typeof s.traffic === "string" && s.traffic.trim()) {
    parts.push(s.traffic.trim().slice(0, 24));
  }
  return parts.join(" · ");
}

export function buildOfferDescription(offer: OfferDTO, locale: SupportedLocale): string {
  const s = (offer.specs || {}) as Record<string, unknown>;
  const c = DESC_COPY[locale] || DESC_COPY.en;
  const parts: string[] = [];

  if (typeof s.cpu === "string" && s.cpu.trim()) {
    parts.push(s.cpu.trim());
  } else if (typeof s.cpu_cores === "number" && s.cpu_cores > 0) {
    parts.push(`${s.cpu_cores}${c.cores}`);
  } else if (typeof s.vcpu === "number" && s.vcpu > 0) {
    parts.push(`${s.vcpu}${c.vcpu}`);
  }

  if (typeof s.ram_gb === "number" && s.ram_gb > 0) {
    const ramStr = s.ram_gb >= 1 ? String(Math.round(s.ram_gb)) : s.ram_gb.toFixed(1);
    parts.push(`${ramStr}${c.ram}${s.ecc ? ` (${c.ecc})` : ""}`);
  }

  if (typeof s.disk_summary === "string" && s.disk_summary.trim()) {
    parts.push(s.disk_summary.trim());
  } else if (typeof s.disk_gb === "number" && s.disk_gb > 0) {
    parts.push(`${Math.round(s.disk_gb)} GB${s.has_nvme ? ` ${c.nvme}` : ""}`);
  }

  if (typeof s.route === "string" && s.route.trim() && s.route !== "Standard KVM") {
    parts.push(s.route.trim());
  }
  const bw = formatBandwidth(
    typeof s.bandwidth_gb === "number" ? s.bandwidth_gb : undefined,
    typeof s.bandwidth_mbps === "number"
      ? s.bandwidth_mbps
      : typeof s.port_speed_mbps === "number"
      ? s.port_speed_mbps
      : undefined,
    locale,
  );
  if (bw) parts.push(bw);
  else if (typeof s.traffic === "string" && s.traffic.trim()) parts.push(s.traffic.trim());

  if (s.ipv6_only) parts.push(c.ipv6Only);
  else if (s.has_ipv4 === true) parts.push(c.ipv4);

  if (offer.setup_fee > 0) parts.push(c.setup);

  if (typeof s.free_tier === "string" && s.free_tier.trim()) parts.push(s.free_tier.trim());
  if (typeof s.operators === "string" && s.operators.trim()) parts.push(s.operators.trim());
  if (typeof s.context_length === "number" && s.context_length > 0) {
    parts.push(`${Math.round(s.context_length / 1000)}K context`);
  }

  const extras: string[] = [];
  if (Array.isArray(s.specials) && s.specials.length > 0) {
    extras.push(...s.specials.slice(0, 6).map(String));
  }
  if (Array.isArray(s.features) && s.features.length > 0) {
    extras.push(...s.features.slice(0, 5).map(String));
  }

  const head = parts.join(c.sep);
  if (extras.length > 0) {
    return head ? `${head}\n${c.highlights}${extras.join(" · ")}` : `${c.highlights}${extras.join(" · ")}`;
  }
  return head;
}
