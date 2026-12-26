import { formatCurrency, formatCycle, summarizeSpecs, type OfferDTO } from "./api";

export interface CompareEntry {
  id: number;
  title: string;
  provider_name: string;
  category: string;
  priceLabel: string;
}

export const COMPARE_STORAGE_KEY = "cloudtape-compare";
export const COMPARE_EVENT = "cloudtape-compare-change";
export const MAX_COMPARE_ITEMS = 4;

export function readCompareList(): CompareEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(COMPARE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.id === "number" && x.id > 0)
      .slice(0, MAX_COMPARE_ITEMS);
  } catch {
    return [];
  }
}

export function writeCompareList(next: CompareEntry[]): void {
  if (typeof window === "undefined") return;
  const trimmed = next.slice(0, MAX_COMPARE_ITEMS);
  try {
    window.localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {}
  window.dispatchEvent(new CustomEvent(COMPARE_EVENT, { detail: trimmed }));
}

export function toggleCompareOffer(o: OfferDTO, locale?: string): CompareEntry[] {
  const curr = readCompareList();
  const exists = curr.some((x) => x.id === o.id);
  const next = exists
    ? curr.filter((x) => x.id !== o.id)
    : curr.length >= MAX_COMPARE_ITEMS
    ? curr
    : [
        ...curr,
        {
          id: o.id,
          title: o.title,
          provider_name: o.provider_name,
          category: o.category,
          priceLabel: `${formatCurrency(o.price_amount, o.currency, o.price_basis === "hour")}${formatCycle(o.price_basis, o.billing_cycle, locale)}`,
        },
      ];
  writeCompareList(next);
  return next;
}

export function removeCompareId(id: number): CompareEntry[] {
  const next = readCompareList().filter((x) => x.id !== id);
  writeCompareList(next);
  return next;
}

export function clearCompareList(): void {
  writeCompareList([]);
}

function escapeMdCell(s: string): string {
  return String(s ?? "—").replaceAll("|", "\\|").replaceAll("\n", " ").trim() || "—";
}

export function formatOffersMarkdownTable(
  title: string,
  offers: OfferDTO[],
  headers: {
    plan: string;
    provider: string;
    region: string;
    specs: string;
    stock: string;
    price: string;
    sourcePrefix?: string;
    stockLabels?: Record<string, string>;
  },
  sourceUrl: string,
  locale?: string,
): string {
  const srcPrefix = headers.sourcePrefix || (locale === "zh" ? "来源" : "Source");
  const stockTxt = (st: string) => headers.stockLabels?.[st] || st;
  const lines = [
    `## ${title}`,
    "",
    `| ${headers.plan} | ${headers.provider} | ${headers.region} | ${headers.specs} | ${headers.stock} | ${headers.price} |`,
    "| --- | --- | --- | --- | --- | --- |",
    ...offers.map((o) => {
      const price = `${formatCurrency(o.price_amount, o.currency, o.price_basis === "hour")}${formatCycle(o.price_basis, o.billing_cycle, locale)}`;
      return `| [${escapeMdCell(o.title)}](${o.source_url}) | ${escapeMdCell(o.provider_name)} | ${escapeMdCell(o.datacenter || o.region.toUpperCase())} | ${escapeMdCell(summarizeSpecs(o))} | ${escapeMdCell(stockTxt(o.stock_status))} | ${escapeMdCell(price)} |`;
    }),
    "",
    `${srcPrefix}: ${sourceUrl}`,
  ];
  return lines.join("\n");
}

export function formatCompareMatrixMarkdown(
  offers: OfferDTO[],
  rows: Array<{ label: string; values: string[] }>,
  sourceUrl: string,
  meta?: { title?: string; fieldCol?: string; sourcePrefix?: string },
): string {
  const fieldCol = meta?.fieldCol || "Field";
  const heading = meta?.title || "CloudTape Comparison";
  const srcPrefix = meta?.sourcePrefix || "Source";
  const head = [fieldCol, ...offers.map((o) => `${o.provider_name} · ${o.title}`)];
  const sep = head.map(() => "---");
  const lines = [
    `# ${heading}`,
    "",
    `| ${head.map(escapeMdCell).join(" | ")} |`,
    `| ${sep.join(" | ")} |`,
    ...rows.map((r) => `| ${escapeMdCell(r.label)} | ${r.values.map(escapeMdCell).join(" | ")} |`),
    "",
    `${srcPrefix}: ${sourceUrl}`,
  ];
  return lines.join("\n");
}
