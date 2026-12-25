import type { SupportedLocale } from "./locales";

export interface MarketStrings {
  tabs: { vps: string; llm: string; gpu: string; esim: string; domains: string };
  vpsType: string;
  vpsTypes: { all: string; vps_only: string; dedicated: string };
  minCpu: string;
  minRam: string;
  billingCycle: string;
  cycles: { all: string; monthly: string; quarterly: string; semiannual: string; annual: string };
  groupSku: string;
  excludeIpv6: string;
  ipv6Badge: string;
  cycleLock: Record<string, string>;
  freeOnly: string;
  hideFree: string;
  runpodOverlap: string;
  b2bBadge: string;
  b2bShort: string;
  b2cBadge: string;
  b2cShort: string;
  esimNotice: string;
  cfDnsHint: string;
  moreDcs: string;
  minVram: string;
  minData: string;
  minDays: string;
  cloudSub: string;
  cloudSubs: { domain: string; infra: string };
  any: string;
  cnyBtn: string;
  cnyHint: string;
  setupFirstYr: string;
  setupFirstYrShort: string;
  quickLabel: string;
  searchPh: { vps: string; llm: string; gpu: string; esim: string; domains: string };
  maxLbl: { vps: string; llm: string; gpu: string; esim: string; domains: string };
  cols: {
    vcpu: string;
    ram: string;
    disk: string;
    ctx: string;
    in1m: string;
    out1m: string;
    extra: string;
    vram: string;
    hostSpec: string;
    nodes: string;
    hourly: string;
    data: string;
    days: string;
    perGb: string;
    ipSms: string;
    totalPrice: string;
    reg: string;
    renew: string;
    transfer: string;
    tco3: string;
    engine: string;
    freeTier: string;
  };
  sorts: {
    price_asc: string;
    price_desc: string;
    unit_asc: string;
    ram_desc: string;
    vram_desc: string;
    output_asc: string;
    input_asc: string;
    ctx_desc: string;
    renewal_asc: string;
    tco3_asc: string;
    updated_desc: string;
  };
  freeBadge: string;
  daysUnit: string;
  perMo: string;
  perHr: string;
  perYr: string;
  hrUnit: string;
  minUnit: string;
  includeAuctions: string;
  filtersBtn: string;
  browseProviders: string;
  allProviders: string;
  trafficPrefix: string;
  clearFilters: string;
  inStockUnit: string;
  homeSearchPh: string;
  homePresets: {
    vps5: string;
    jpVps: string;
    bwh: string;
    auctions: string;
    deepseek: string;
    rtx4090: string;
    jpEsim: string;
    comRenew: string;
  };
  comparePresets: {
    vps5Title: string;
    vps5Desc: string;
    jpTitle: string;
    jpDesc: string;
    llmTitle: string;
    llmDesc: string;
    comTitle: string;
    comDesc: string;
  };
  sync: {
    pending: string;
    justNow: string;
    minAgo: string;
    hrAgo: string;
    syncIssue: string;
    syncIssueLastOk: string;
    guarded: string;
  };
  esimCountries: Record<string, string>;
}

const ZH: MarketStrings = {
  tabs: { vps: "VPS / 独服", llm: "大模型 API", gpu: "云 GPU", esim: "全球 eSIM", domains: "域名 / 云存储" },
  vpsType: "机器类型",
  vpsTypes: { all: "全部", vps_only: "云 VPS", dedicated: "物理独服" },
  minCpu: "最低 vCPU",
  minRam: "最低内存",
  billingCycle: "付款周期",
  cycles: { all: "不限", monthly: "月付", quarterly: "季付", semiannual: "半年付", annual: "年付" },
  groupSku: "合并同款机房",
  excludeIpv6: "不要纯 IPv6",
  ipv6Badge: "仅 IPv6",
  cycleLock: { annual: "年付", semiannual: "半年付", quarterly: "季付" },
  freeOnly: "只看免费",
  hideFree: "藏掉免费档",
  runpodOverlap: "经 RunPod",
  b2bBadge: "B2B 批发",
  b2bShort: "批发",
  b2cBadge: "零售",
  b2cShort: "零售",
  esimNotice: "eSIM Access 是批发价，已过滤小于 1GB 的套餐",
  cfDnsHint: "需用 CF DNS",
  moreDcs: "机房",
  minVram: "最低显存",
  minData: "最低流量",
  minDays: "最少天数",
  cloudSub: "子分类",
  cloudSubs: { domain: "域名比价", infra: "云存储 / 数据库" },
  any: "不限",
  cnyBtn: "显示人民币",
  cnyHint: "已显示 ¥",
  setupFirstYr: "含安装费首年均",
  setupFirstYrShort: "首年均",
  quickLabel: "常用",
  searchPh: {
    vps: "搜套餐、商家或机房",
    llm: "搜模型名",
    gpu: "搜显卡型号",
    esim: "搜国家或地区",
    domains: "搜后缀或服务",
  },
  maxLbl: {
    vps: "月预算上限 (USD)",
    llm: "每百万 Token 上限 ($)",
    gpu: "时租上限 ($/hr)",
    esim: "套餐总价上限 (USD)",
    domains: "年费上限 (USD)",
  },
  cols: {
    vcpu: "vCPU",
    ram: "内存",
    disk: "硬盘",
    ctx: "上下文",
    in1m: "输入 $/1M",
    out1m: "输出 $/1M",
    extra: "缓存 / 量化",
    vram: "显存",
    hostSpec: "CPU / 内存",
    nodes: "可用节点",
    hourly: "时租",
    data: "流量",
    days: "天数",
    perGb: "每 GB 价",
    ipSms: "IP / 短信",
    totalPrice: "总价",
    reg: "首年注册",
    renew: "次年续费",
    transfer: "转入",
    tco3: "3 年总价",
    engine: "类型 / 引擎",
    freeTier: "免费额度 / 说明",
  },
  sorts: {
    price_asc: "价格从低到高",
    price_desc: "价格从高到低",
    unit_asc: "性价比单价优先",
    ram_desc: "内存从大到小",
    vram_desc: "显存从大到小",
    output_asc: "输出单价从低到高",
    input_asc: "输入单价从低到高",
    ctx_desc: "上下文从长到短",
    renewal_asc: "续费价从低到高",
    tco3_asc: "3 年总价从低到高",
    updated_desc: "最近更新",
  },
  freeBadge: "免费",
  daysUnit: "天",
  perMo: "/月",
  perHr: "/时",
  perYr: "/年",
  hrUnit: "小时",
  minUnit: "分钟",
  includeAuctions: "含拍卖机例行降价",
  filtersBtn: "更多筛选",
  browseProviders: "商家",
  allProviders: "全部商家",
  trafficPrefix: "流量 ",
  clearFilters: "清空",
  inStockUnit: "有货",
  homeSearchPh: "搜套餐、机房、模型或后缀",
  homePresets: {
    vps5: "$5 以内",
    jpVps: "日本",
    bwh: "搬瓦工",
    auctions: "Hetzner 拍卖",
    deepseek: "DeepSeek",
    rtx4090: "RTX 4090",
    jpEsim: "日本 eSIM",
    comRenew: ".com 续费",
  },
  comparePresets: {
    vps5Title: "入门 $5 VPS：Vultr vs Linode",
    vps5Desc: "同价位 1核 1GB 云主机（含公网 IPv4）配置与月流量对比",
    jpTitle: "日本节点比价：搬瓦工 vs Vultr vs Linode",
    jpDesc: "亚太低延迟机房现货并排对比周期、线路与月均价",
    llmTitle: "DeepSeek 大模型：OpenRouter vs DeepInfra",
    llmDesc: "同款开源模型跨推理渠道对比百万 Token 输入/输出价",
    comTitle: ".com 域名续费：Cloudflare vs Porkbun",
    comDesc: "首年注册、次年续费、转入价与 3 年总成本透明对比",
  },
  sync: {
    pending: "等待同步",
    justNow: "刚刚同步",
    minAgo: "{n} 分钟前",
    hrAgo: "{n} 小时前",
    syncIssue: "同步异常",
    syncIssueLastOk: "同步异常（上次成功 {t}）",
    guarded: "防异常保护（{t}）",
  },
  esimCountries: {
    Japan: "日本",
    Singapore: "新加坡",
    "Hong Kong": "香港",
    "United States": "美国",
    Europe: "欧洲",
    Korea: "韩国",
    Thailand: "泰国",
  },
};

const EN: MarketStrings = {
  tabs: { vps: "VPS & Dedicated", llm: "LLM APIs", gpu: "Cloud GPUs", esim: "Travel eSIM", domains: "Domains & Cloud" },
  vpsType: "Server Type",
  vpsTypes: { all: "All", vps_only: "Cloud VPS", dedicated: "Dedicated" },
  minCpu: "Min vCPU",
  minRam: "Min RAM",
  billingCycle: "Billing Cycle",
  cycles: { all: "Any", monthly: "Monthly", quarterly: "Quarterly", semiannual: "6-Month", annual: "Annual" },
  groupSku: "Group by SKU",
  excludeIpv6: "Exclude IPv6-only",
  ipv6Badge: "IPv6-only",
  cycleLock: { annual: "Annual lock", semiannual: "6-mo term", quarterly: "Quarterly" },
  freeOnly: "Free models only",
  hideFree: "Hide free tier",
  runpodOverlap: "Via RunPod",
  b2bBadge: "B2B Wholesale",
  b2bShort: "B2B",
  b2cBadge: "B2C Retail",
  b2cShort: "B2C",
  esimNotice: "eSIM Access shows reseller wholesale rates; <1GB micro-packs filtered out.",
  cfDnsHint: "Requires CF DNS",
  moreDcs: "DCs",
  minVram: "Min VRAM",
  minData: "Min Data",
  minDays: "Min Validity",
  cloudSub: "Sub-Market",
  cloudSubs: { domain: "Domains", infra: "Storage & DB" },
  any: "Any",
  cnyBtn: "Approx. ¥ CNY",
  cnyHint: "Native + ¥ CNY",
  setupFirstYr: "1st-yr avg w/ setup",
  setupFirstYrShort: "1st-yr avg",
  quickLabel: "Quick pick",
  searchPh: {
    vps: "Plan, provider, or DC...",
    llm: "DeepSeek, Claude, GPT...",
    gpu: "4090, H100, A100, L40S...",
    esim: "Japan, Singapore, Europe...",
    domains: ".com, .ai, .dev, R2...",
  },
  maxLbl: {
    vps: "Max Monthly (USD)",
    llm: "Max $/1M Tokens",
    gpu: "Max Hourly ($/hr)",
    esim: "Max Plan Price (USD)",
    domains: "Max Annual (USD)",
  },
  cols: {
    vcpu: "vCPU",
    ram: "RAM",
    disk: "Storage",
    ctx: "Context",
    in1m: "Input /1M",
    out1m: "Output /1M",
    extra: "Cache / Quant",
    vram: "VRAM",
    hostSpec: "CPU / RAM",
    nodes: "Availability",
    hourly: "Hourly",
    data: "Data",
    days: "Days",
    perGb: "$/GB",
    ipSms: "IP / SMS",
    totalPrice: "Total",
    reg: "Register",
    renew: "Renew /yr",
    transfer: "Transfer",
    tco3: "3-Yr Total",
    engine: "Type / Engine",
    freeTier: "Free Tier / Notes",
  },
  sorts: {
    price_asc: "Price: Low to High",
    price_desc: "Price: High to Low",
    unit_asc: "Best Unit Value",
    ram_desc: "Most RAM First",
    vram_desc: "Most VRAM First",
    output_asc: "Output $/1M: Low",
    input_asc: "Input $/1M: Low",
    ctx_desc: "Largest Context",
    renewal_asc: "Lowest Renewal",
    tco3_asc: "Lowest 3-Yr Total",
    updated_desc: "Recently Updated",
  },
  freeBadge: "FREE",
  daysUnit: "d",
  perMo: "/mo",
  perHr: "/hr",
  perYr: "/yr",
  hrUnit: "h",
  minUnit: "m",
  includeAuctions: "Include auction ticks",
  filtersBtn: "Filters",
  browseProviders: "Browse by Provider",
  allProviders: "All sources",
  trafficPrefix: "BW ",
  clearFilters: "Clear all",
  inStockUnit: "in stock",
  homeSearchPh: "Search VPS, GPU, LLM model, country eSIM, or .com...",
  homePresets: {
    vps5: "$5/mo VPS",
    jpVps: "Japan VPS",
    bwh: "BandwagonHost",
    auctions: "Hetzner Auctions",
    deepseek: "DeepSeek API",
    rtx4090: "RTX 4090 GPU",
    jpEsim: "Japan eSIM",
    comRenew: ".com Renewals",
  },
  comparePresets: {
    vps5Title: "Entry $5 VPS: Vultr vs Linode",
    vps5Desc: "1 vCPU 1GB IPv4 cloud plans compared side by side",
    jpTitle: "Japan VPS: BWH vs Vultr vs Linode",
    jpDesc: "Compare in-stock Tokyo / Osaka nodes across 3 providers",
    llmTitle: "DeepSeek API: OpenRouter vs DeepInfra",
    llmDesc: "Same open-weight family compared per 1M input/output tokens",
    comTitle: ".com Renewals: Cloudflare vs Porkbun",
    comDesc: "First-year registration, renewal, transfer & 3-year total",
  },
  sync: {
    pending: "Pending",
    justNow: "Just now",
    minAgo: "{n}m ago",
    hrAgo: "{n}h ago",
    syncIssue: "Sync issue",
    syncIssueLastOk: "Sync issue (last ok {t})",
    guarded: "Guarded ({t})",
  },
  esimCountries: {
    Japan: "Japan",
    Singapore: "Singapore",
    "Hong Kong": "Hong Kong",
    "United States": "US",
    Europe: "Europe",
    Korea: "Korea",
    Thailand: "Thailand",
  },
};

const JA: MarketStrings = {
  ...EN,
  tabs: { vps: "VPS・専用サーバ", llm: "LLM API", gpu: "クラウド GPU", esim: "海外 eSIM", domains: "ドメイン・クラウド" },
  vpsType: "サーバ種別",
  vpsTypes: { all: "すべて", vps_only: "クラウド VPS", dedicated: "専用サーバ" },
  minCpu: "最小 vCPU",
  minRam: "最小メモリ",
  billingCycle: "請求周期",
  cycles: { all: "指定なし", monthly: "月額", quarterly: "3ヶ月", semiannual: "半年", annual: "年額" },
  groupSku: "モデル別に拠点を集約",
  excludeIpv6: "IPv6専用を除外",
  ipv6Badge: "IPv6専用",
  cycleLock: { annual: "年払い固定", semiannual: "半年払い", quarterly: "3ヶ月〜" },
  freeOnly: "無料モデルのみ",
  hideFree: "無料枠を非表示",
  runpodOverlap: "RunPod 経由",
  b2bBadge: "B2B 卸価格",
  b2bShort: "B2B",
  b2cBadge: "個人向け小売",
  b2cShort: "小売",
  esimNotice: "eSIM Access は法人向け卸参考価格（1GB未満の小容量プランを除外済）",
  cfDnsHint: "CF DNS 必須",
  moreDcs: "拠点",
  minVram: "最小 VRAM",
  minData: "最小容量",
  minDays: "最小日数",
  cloudSub: "サブカテゴリ",
  cloudSubs: { domain: "ドメイン比較", infra: "ストレージ・DB" },
  any: "指定なし",
  cnyBtn: "参考人民元 ¥",
  cnyHint: "元通貨 + ¥",
  setupFirstYr: "初期費込初年平均",
  setupFirstYrShort: "初年平均",
  quickLabel: "クイック絞込",
  searchPh: {
    vps: "プラン・提供元・拠点（Tokyo / Hetzner 等）...",
    llm: "モデル名（DeepSeek / Claude / GPT / Qwen）...",
    gpu: "GPU 型番（4090 / H100 / A100 / L40S）...",
    esim: "渡航先（Japan / Singapore / Europe）...",
    domains: "TLD・サービス（.com / .ai / .dev / R2）...",
  },
  maxLbl: {
    vps: "月額上限 (USD)",
    llm: "100万トークン上限 ($)",
    gpu: "時給上限 ($/hr)",
    esim: "プラン総額上限 (USD)",
    domains: "年額上限 (USD)",
  },
  cols: {
    ...EN.cols,
    ram: "メモリ",
    disk: "ストレージ",
    ctx: "コンテキスト",
    in1m: "入力 $/1M",
    out1m: "出力 $/1M",
    hourly: "時給",
    data: "容量",
    days: "日数",
    totalPrice: "総額",
    reg: "初年度登録",
    renew: "更新料/年",
    transfer: "移管",
    tco3: "3年総額",
    engine: "種別・エンジン",
    freeTier: "無料枠・備考",
  },
  sorts: {
    price_asc: "価格が安い順",
    price_desc: "価格が高い順",
    unit_asc: "単価コスパ順",
    ram_desc: "メモリが多い順",
    vram_desc: "VRAMが多い順",
    output_asc: "出力単価が安い順",
    input_asc: "入力単価が安い順",
    ctx_desc: "コンテキスト長順",
    renewal_asc: "更新料が安い順",
    tco3_asc: "3年総額が安い順",
    updated_desc: "更新が新しい順",
  },
  freeBadge: "無料",
  daysUnit: "日",
  perMo: "/月",
  perHr: "/時",
  perYr: "/年",
  hrUnit: "時間",
  minUnit: "分",
  includeAuctions: "オークション定時値下げを含む",
  filtersBtn: "絞り込み",
  browseProviders: "提供元から探す",
  allProviders: "すべて表示",
  trafficPrefix: "通信 ",
  clearFilters: "クリア",
  inStockUnit: "在庫",
  homeSearchPh: "VPS・GPU・LLM モデル・国別 eSIM・.com を検索...",
  homePresets: {
    vps5: "月額 $5 VPS",
    jpVps: "日本リージョン",
    bwh: "BandwagonHost",
    auctions: "Hetzner オークション",
    deepseek: "DeepSeek API",
    rtx4090: "RTX 4090 GPU",
    jpEsim: "日本 eSIM",
    comRenew: ".com 更新比較",
  },
  comparePresets: {
    vps5Title: "入門 $5 VPS：Vultr vs Linode",
    vps5Desc: "IPv4 付き 1 vCPU 1GB クラウドプランを横並び比較",
    jpTitle: "日本ノード比較：BWH vs Vultr vs Linode",
    jpDesc: "東京・大阪リージョンの在庫ありプランを比較",
    llmTitle: "DeepSeek API：OpenRouter vs DeepInfra",
    llmDesc: "同一モデルの 100万入出力トークン単価を比較",
    comTitle: ".com 更新比較：Cloudflare vs Porkbun",
    comDesc: "初年度登録・更新・移管と 3年総額を比較",
  },
  sync: {
    pending: "同期待機",
    justNow: "たった今",
    minAgo: "{n}分前",
    hrAgo: "{n}時間前",
    syncIssue: "同期エラー",
    syncIssueLastOk: "同期エラー（前回成功 {t}）",
    guarded: "保護停止中（{t}）",
  },
  esimCountries: {
    Japan: "日本",
    Singapore: "シンガポール",
    "Hong Kong": "香港",
    "United States": "米国",
    Europe: "欧州",
    Korea: "韓国",
    Thailand: "タイ",
  },
};

const KO: MarketStrings = {
  ...EN,
  tabs: { vps: "VPS·단독서버", llm: "LLM API", gpu: "클라우드 GPU", esim: "글로벌 eSIM", domains: "도메인·클라우드" },
  vpsType: "서버 유형",
  vpsTypes: { all: "전체", vps_only: "클라우드 VPS", dedicated: "단독서버" },
  minCpu: "최소 vCPU",
  minRam: "최소 메모리",
  billingCycle: "결제 주기",
  cycles: { all: "전체", monthly: "월간", quarterly: "분기", semiannual: "반기", annual: "연간" },
  groupSku: "모델별 리전 묶기",
  excludeIpv6: "IPv6 전용 제외",
  ipv6Badge: "IPv6 전용",
  cycleLock: { annual: "연간 약정", semiannual: "6개월 약정", quarterly: "분기 결제" },
  freeOnly: "무료 모델만",
  hideFree: "무료 티어 숨김",
  runpodOverlap: "RunPod 경유",
  b2bBadge: "B2B 도매가",
  b2bShort: "B2B",
  b2cBadge: "B2C 소매",
  b2cShort: "소매",
  esimNotice: "eSIM Access는 리셀러 도매 참고가이며 1GB 미만 소용량은 제외됨",
  cfDnsHint: "CF DNS 필수",
  moreDcs: "리전",
  minVram: "최소 VRAM",
  minData: "최소 데이터",
  minDays: "최소 기간",
  cloudSub: "세부 분류",
  cloudSubs: { domain: "도메인 비교", infra: "스토리지·DB" },
  any: "제한 없음",
  cnyBtn: "참고 위안화 ¥",
  cnyHint: "원통화 + ¥",
  setupFirstYr: "설치비 포함 첫해 평균",
  setupFirstYrShort: "첫해 평균",
  quickLabel: "빠른 필터",
  searchPh: {
    vps: "플랜, 공급사, 리전(Tokyo / Hetzner 등)...",
    llm: "모델명(DeepSeek / Claude / GPT / Qwen)...",
    gpu: "GPU 모델(4090 / H100 / A100 / L40S)...",
    esim: "국가/지역(Japan / Singapore / Europe)...",
    domains: "TLD 또는 서비스(.com / .ai / .dev / R2)...",
  },
  maxLbl: {
    vps: "월 예산 상한 (USD)",
    llm: "100만 토큰 상한 ($)",
    gpu: "시간당 상한 ($/hr)",
    esim: "총 요금 상한 (USD)",
    domains: "연간 상한 (USD)",
  },
  cols: {
    ...EN.cols,
    ram: "메모리",
    disk: "스토리지",
    ctx: "컨텍스트",
    in1m: "입력 $/1M",
    out1m: "출력 $/1M",
    hourly: "시간당",
    data: "데이터",
    days: "기간",
    totalPrice: "총액",
    reg: "첫해 등록",
    renew: "갱신가/년",
    transfer: "이전",
    tco3: "3년 총액",
    engine: "유형 / 엔진",
    freeTier: "무료 한도 / 비고",
  },
  sorts: {
    price_asc: "낮은 가격순",
    price_desc: "높은 가격순",
    unit_asc: "가성비 단가순",
    ram_desc: "메모리 큰 순",
    vram_desc: "VRAM 큰 순",
    output_asc: "출력 단가 낮은 순",
    input_asc: "입력 단가 낮은 순",
    ctx_desc: "컨텍스트 긴 순",
    renewal_asc: "갱신가 낮은 순",
    tco3_asc: "3년 총액 낮은 순",
    updated_desc: "최근 업데이트",
  },
  freeBadge: "무료",
  daysUnit: "일",
  perMo: "/월",
  perHr: "/시간",
  perYr: "/년",
  hrUnit: "시간",
  minUnit: "분",
  includeAuctions: "경매 정기 인하 포함",
  filtersBtn: "필터",
  browseProviders: "공급사별 바로가기",
  allProviders: "전체 보기",
  trafficPrefix: "트래픽 ",
  clearFilters: "초기화",
  inStockUnit: "재고",
  homeSearchPh: "VPS, GPU, LLM 모델, 국가 eSIM, .com 검색...",
  homePresets: {
    vps5: "월 $5 VPS",
    jpVps: "일본 리전",
    bwh: "BandwagonHost",
    auctions: "Hetzner 경매",
    deepseek: "DeepSeek API",
    rtx4090: "RTX 4090 GPU",
    jpEsim: "일본 eSIM",
    comRenew: ".com 갱신 비교",
  },
  comparePresets: {
    vps5Title: "입문 $5 VPS: Vultr vs Linode",
    vps5Desc: "IPv4 포함 1 vCPU 1GB 클라우드 플랜 나란히 비교",
    jpTitle: "일본 노드: BWH vs Vultr vs Linode",
    jpDesc: "도쿄·오사카 재고 플랜의 주기 및 월환산가 비교",
    llmTitle: "DeepSeek API: OpenRouter vs DeepInfra",
    llmDesc: "동일 오픈 모델 100만 입출력 토큰 단가 비교",
    comTitle: ".com 도메인 갱신: Cloudflare vs Porkbun",
    comDesc: "첫해 등록·갱신·이전 및 3년 총비용 비교",
  },
  sync: {
    pending: "동기화 대기",
    justNow: "방금 전",
    minAgo: "{n}분 전",
    hrAgo: "{n}시간 전",
    syncIssue: "동기화 오류",
    syncIssueLastOk: "동기화 오류 (마지막 성공 {t})",
    guarded: "보호 모드 ({t})",
  },
  esimCountries: {
    Japan: "일본",
    Singapore: "싱가포르",
    "Hong Kong": "홍콩",
    "United States": "미국",
    Europe: "유럽",
    Korea: "한국",
    Thailand: "태국",
  },
};

const ES: MarketStrings = {
  ...EN,
  tabs: { vps: "VPS y Dedicados", llm: "APIs LLM", gpu: "GPUs Cloud", esim: "eSIM Viaje", domains: "Dominios y Cloud" },
  vpsType: "Tipo",
  vpsTypes: { all: "Todo", vps_only: "VPS Cloud", dedicated: "Dedicados" },
  minCpu: "vCPU mín.",
  minRam: "RAM mín.",
  billingCycle: "Ciclo de pago",
  cycles: { all: "Todos", monthly: "Mensual", quarterly: "Trimestral", semiannual: "Semestral", annual: "Anual" },
  groupSku: "Agrupar por SKU",
  excludeIpv6: "Excluir solo IPv6",
  ipv6Badge: "Solo IPv6",
  cycleLock: { annual: "Compromiso anual", semiannual: "6 meses", quarterly: "Trimestral" },
  freeOnly: "Solo gratuitos",
  hideFree: "Ocultar gratuitos",
  runpodOverlap: "Vía RunPod",
  b2bBadge: "B2B Mayorista",
  b2bShort: "B2B",
  b2cBadge: "B2C Minorista",
  b2cShort: "B2C",
  esimNotice: "eSIM Access muestra tarifas mayoristas B2B; planes <1GB filtrados.",
  cfDnsHint: "Requiere CF DNS",
  moreDcs: "DCs",
  minVram: "VRAM mín.",
  minData: "Datos mín.",
  minDays: "Días mín.",
  cloudSub: "Submercado",
  cloudSubs: { domain: "Dominios", infra: "Almacenamiento y DB" },
  any: "Todos",
  cnyBtn: "Aprox. ¥ CNY",
  cnyHint: "Nativo + ¥",
  setupFirstYr: "Media 1er año c/ alta",
  setupFirstYrShort: "Media 1er año",
  quickLabel: "Acceso rápido",
  searchPh: {
    vps: "Plan, proveedor, DC (Tokyo, Hetzner)...",
    llm: "Modelo (DeepSeek, Claude, GPT, Qwen)...",
    gpu: "GPU (4090, H100, A100, L40S)...",
    esim: "Destino (Japan, Singapore, Europe)...",
    domains: "TLD o servicio (.com, .ai, .dev, R2)...",
  },
  maxLbl: {
    vps: "Máx. mensual (USD)",
    llm: "Máx. $/1M tokens",
    gpu: "Máx. por hora ($/h)",
    esim: "Precio máx. (USD)",
    domains: "Máx. anual (USD)",
  },
  cols: {
    ...EN.cols,
    disk: "Disco",
    ctx: "Contexto",
    in1m: "Entrada /1M",
    out1m: "Salida /1M",
    hourly: "Por hora",
    data: "Datos",
    days: "Días",
    totalPrice: "Total",
    reg: "Registro",
    renew: "Renovación",
    transfer: "Transfer.",
    tco3: "Total 3 años",
    engine: "Tipo / Motor",
    freeTier: "Capa gratis / Notas",
  },
  sorts: {
    price_asc: "Precio: menor a mayor",
    price_desc: "Precio: mayor a menor",
    unit_asc: "Mejor coste unitario",
    ram_desc: "Mayor RAM",
    vram_desc: "Mayor VRAM",
    output_asc: "Menor salida $/1M",
    input_asc: "Menor entrada $/1M",
    ctx_desc: "Mayor contexto",
    renewal_asc: "Menor renovación",
    tco3_asc: "Menor total 3 años",
    updated_desc: "Más reciente",
  },
  freeBadge: "GRATIS",
  daysUnit: "d",
  perMo: "/mes",
  perHr: "/h",
  perYr: "/año",
  hrUnit: "h",
  minUnit: "m",
  includeAuctions: "Incluir bajadas de subasta",
  filtersBtn: "Filtros",
  browseProviders: "Por proveedor",
  allProviders: "Ver todos",
  trafficPrefix: "Tráfico ",
  clearFilters: "Limpiar",
  inStockUnit: "en stock",
  homeSearchPh: "Busca VPS, GPU, modelo LLM, eSIM o .com...",
  homePresets: {
    vps5: "VPS $5/mes",
    jpVps: "VPS Japón",
    bwh: "BandwagonHost",
    auctions: "Subastas Hetzner",
    deepseek: "DeepSeek API",
    rtx4090: "RTX 4090 GPU",
    jpEsim: "eSIM Japón",
    comRenew: "Renovación .com",
  },
  comparePresets: {
    vps5Title: "VPS $5: Vultr vs Linode",
    vps5Desc: "Planes cloud 1 vCPU 1GB con IPv4 lado a lado",
    jpTitle: "VPS Japón: BWH vs Vultr vs Linode",
    jpDesc: "Nodos en Tokio/Osaka en stock comparados",
    llmTitle: "DeepSeek API: OpenRouter vs DeepInfra",
    llmDesc: "Misma familia abierta por millón de tokens",
    comTitle: "Renovación .com: Cloudflare vs Porkbun",
    comDesc: "Registro, renovación, transferencia y total a 3 años",
  },
  sync: {
    pending: "Pendiente",
    justNow: "Ahora",
    minAgo: "hace {n}m",
    hrAgo: "hace {n}h",
    syncIssue: "Error de sync",
    syncIssueLastOk: "Error (último ok {t})",
    guarded: "Protegido ({t})",
  },
  esimCountries: {
    Japan: "Japón",
    Singapore: "Singapur",
    "Hong Kong": "Hong Kong",
    "United States": "EE. UU.",
    Europe: "Europa",
    Korea: "Corea",
    Thailand: "Tailandia",
  },
};

const DE: MarketStrings = {
  ...EN,
  tabs: { vps: "VPS & Dedicated", llm: "LLM-APIs", gpu: "Cloud-GPUs", esim: "Reise-eSIM", domains: "Domains & Cloud" },
  vpsType: "Servertyp",
  vpsTypes: { all: "Alle", vps_only: "Cloud-VPS", dedicated: "Dedicated" },
  minCpu: "Min. vCPU",
  minRam: "Min. RAM",
  billingCycle: "Abrechnung",
  cycles: { all: "Alle", monthly: "Monatlich", quarterly: "Quartal", semiannual: "Halbjährlich", annual: "Jährlich" },
  groupSku: "Nach SKU gruppieren",
  excludeIpv6: "Ohne IPv6-only",
  ipv6Badge: "Nur IPv6",
  cycleLock: { annual: "Jahresbindung", semiannual: "6 Monate", quarterly: "Quartal" },
  freeOnly: "Nur kostenlose Modelle",
  hideFree: "Free-Tier ausblenden",
  runpodOverlap: "Über RunPod",
  b2bBadge: "B2B-Großhandel",
  b2bShort: "B2B",
  b2cBadge: "B2C-Privat",
  b2cShort: "B2C",
  esimNotice: "eSIM Access zeigt B2B-Großhandelspreise; Pakete <1GB gefiltert.",
  cfDnsHint: "CF-DNS nötig",
  moreDcs: "RZs",
  minVram: "Min. VRAM",
  minData: "Min. Volumen",
  minDays: "Min. Laufzeit",
  cloudSub: "Bereich",
  cloudSubs: { domain: "Domains", infra: "Storage & DB" },
  any: "Alle",
  cnyBtn: "Ca. ¥ CNY",
  cnyHint: "Original + ¥",
  setupFirstYr: "1. Jahr Ø inkl. Setup",
  setupFirstYrShort: "1. Jahr Ø",
  quickLabel: "Schnellwahl",
  searchPh: {
    vps: "Tarif, Anbieter, RZ (Tokyo, Hetzner)...",
    llm: "Modell (DeepSeek, Claude, GPT, Qwen)...",
    gpu: "GPU (4090, H100, A100, L40S)...",
    esim: "Reiseziel (Japan, Singapore, Europe)...",
    domains: "TLD oder Dienst (.com, .ai, .dev, R2)...",
  },
  maxLbl: {
    vps: "Max. pro Monat (USD)",
    llm: "Max. $/1M Tokens",
    gpu: "Max. pro Stunde ($/Std.)",
    esim: "Max. Paketpreis (USD)",
    domains: "Max. pro Jahr (USD)",
  },
  cols: {
    ...EN.cols,
    disk: "Speicher",
    ctx: "Kontext",
    in1m: "Input /1M",
    out1m: "Output /1M",
    hourly: "Stunde",
    data: "Daten",
    days: "Tage",
    totalPrice: "Gesamt",
    reg: "Registrierung",
    renew: "Verlängerung",
    transfer: "Transfer",
    tco3: "3-Jahres-Summe",
    engine: "Typ / Engine",
    freeTier: "Free-Tier / Hinweise",
  },
  sorts: {
    price_asc: "Preis aufsteigend",
    price_desc: "Preis absteigend",
    unit_asc: "Bester Einheitspreis",
    ram_desc: "Meister RAM",
    vram_desc: "Meister VRAM",
    output_asc: "Günstigster Output $/1M",
    input_asc: "Günstigster Input $/1M",
    ctx_desc: "Größter Kontext",
    renewal_asc: "Günstigste Verlängerung",
    tco3_asc: "Günstigste 3 Jahre",
    updated_desc: "Zuletzt aktualisiert",
  },
  freeBadge: "GRATIS",
  daysUnit: "T.",
  perMo: "/Mon.",
  perHr: "/Std.",
  perYr: "/Jahr",
  hrUnit: "Std.",
  minUnit: "Min.",
  includeAuctions: "Auktions-Schritte einbeziehen",
  filtersBtn: "Filter",
  browseProviders: "Nach Anbieter",
  allProviders: "Alle ansehen",
  trafficPrefix: "Traffic ",
  clearFilters: "Zurücksetzen",
  inStockUnit: "verfügbar",
  homeSearchPh: "VPS, GPU, LLM-Modell, eSIM oder .com suchen...",
  homePresets: {
    vps5: "$5-VPS",
    jpVps: "Japan-VPS",
    bwh: "BandwagonHost",
    auctions: "Hetzner-Börse",
    deepseek: "DeepSeek API",
    rtx4090: "RTX 4090 GPU",
    jpEsim: "Japan-eSIM",
    comRenew: ".com-Verlängerung",
  },
  comparePresets: {
    vps5Title: "$5-Einstiegs-VPS: Vultr vs Linode",
    vps5Desc: "1 vCPU 1GB IPv4 Cloud-Tarife direkt verglichen",
    jpTitle: "Japan-VPS: BWH vs Vultr vs Linode",
    jpDesc: "Verfügbare Tokio-/Osaka-Standorte im Vergleich",
    llmTitle: "DeepSeek API: OpenRouter vs DeepInfra",
    llmDesc: "Gleiche Open-Weight-Familie pro 1M Tokens",
    comTitle: ".com-Verlängerung: Cloudflare vs Porkbun",
    comDesc: "Registrierung, Verlängerung, Transfer & 3-Jahres-Summe",
  },
  sync: {
    pending: "Ausstehend",
    justNow: "Gerade eben",
    minAgo: "vor {n} Min.",
    hrAgo: "vor {n} Std.",
    syncIssue: "Sync-Fehler",
    syncIssueLastOk: "Sync-Fehler (zuletzt ok {t})",
    guarded: "Geschützt ({t})",
  },
  esimCountries: {
    Japan: "Japan",
    Singapore: "Singapur",
    "Hong Kong": "Hongkong",
    "United States": "USA",
    Europe: "Europa",
    Korea: "Korea",
    Thailand: "Thailand",
  },
};

export const MARKET_STRINGS: Record<SupportedLocale, MarketStrings> = {
  zh: ZH,
  en: EN,
  ja: JA,
  ko: KO,
  es: ES,
  de: DE,
};
