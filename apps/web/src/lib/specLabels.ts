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
