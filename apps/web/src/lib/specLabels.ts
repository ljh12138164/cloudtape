import type { SupportedLocale } from "@/i18n/locales";

const ZH_SPEC_LABELS: Record<string, string> = {
  vcpu: "CPU 核数",
  cpu: "处理器型号",
  ram_gb: "内存 (GB)",
  ram_raw: "内存规格",
  ecc: "ECC 纠错内存",
  disk_gb: "硬盘 (GB)",
  disk_summary: "硬盘配置",
  has_nvme: "NVMe 固态盘",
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
  stock_label: "库存等级",
  model_id: "模型 ID",
  context_length: "上下文窗口",
  input_per_1m: "输入单价 ($/1M)",
  output_per_1m: "输出单价 ($/1M)",
  cache_read_1m: "缓存读取 ($/1M)",
  blended_per_1m: "综合单价 ($/1M)",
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
  ram_gb: "RAM (GB)",
  ram_raw: "RAM Spec",
  ecc: "ECC Memory",
  disk_gb: "Disk (GB)",
  disk_summary: "Storage",
  has_nvme: "NVMe SSD",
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
  stock_label: "Stock Level",
  model_id: "Model ID",
  context_length: "Context Window",
  input_per_1m: "Input ($/1M)",
  output_per_1m: "Output ($/1M)",
  cache_read_1m: "Cache Read ($/1M)",
  blended_per_1m: "Blended ($/1M)",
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

export function formatSpecKey(key: string, locale: SupportedLocale): string {
  const map = locale === "zh" ? ZH_SPEC_LABELS : EN_SPEC_LABELS;
  return map[key] || key.replace(/_/g, " ");
}

export function formatSpecValue(key: string, val: unknown, locale: SupportedLocale): string {
  if (val === undefined || val === null || val === "") return "—";
  if (typeof val === "boolean") {
    return locale === "zh" ? (val ? "是" : "否") : val ? "Yes" : "No";
  }
  if (Array.isArray(val)) return val.join(", ");
  if (key === "context_length" && typeof val === "number" && val >= 1000) {
    return `${Math.round(val / 1000)}K tokens`;
  }
  if (
    ["registration", "renewal", "transfer", "tco_3yr", "input_per_1m", "output_per_1m", "cache_read_1m", "blended_per_1m", "cost_per_gb", "community_price", "secure_price", "hourly_usd", "price_usd"].includes(key) &&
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
