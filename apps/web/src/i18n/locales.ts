export const SUPPORTED_LOCALES = ["en", "zh", "ja", "ko", "es", "de"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: SupportedLocale = "en";
export const LOCALE_STORAGE_KEY = "cloudtape-lang";
export const LOCALE_COOKIE_NAME = "cloudtape_lang";

export interface LocaleConfig {
  code: SupportedLocale;
  pathPrefix: string;
  htmlLang: string;
  hreflang: string;
  ogLocale: string;
  nativeLabel: string;
  shortLabel: string;
}

export const LOCALE_CONFIGS: Record<SupportedLocale, LocaleConfig> = {
  en: { code: "en", pathPrefix: "", htmlLang: "en", hreflang: "en", ogLocale: "en_US", nativeLabel: "English", shortLabel: "EN" },
  zh: { code: "zh", pathPrefix: "/zh", htmlLang: "zh-CN", hreflang: "zh-Hans", ogLocale: "zh_CN", nativeLabel: "简体中文", shortLabel: "中文" },
  ja: { code: "ja", pathPrefix: "/ja", htmlLang: "ja", hreflang: "ja", ogLocale: "ja_JP", nativeLabel: "日本語", shortLabel: "日本語" },
  ko: { code: "ko", pathPrefix: "/ko", htmlLang: "ko", hreflang: "ko", ogLocale: "ko_KR", nativeLabel: "한국어", shortLabel: "한국어" },
  es: { code: "es", pathPrefix: "/es", htmlLang: "es", hreflang: "es", ogLocale: "es_ES", nativeLabel: "Español", shortLabel: "ES" },
  de: { code: "de", pathPrefix: "/de", htmlLang: "de", hreflang: "de", ogLocale: "de_DE", nativeLabel: "Deutsch", shortLabel: "DE" },
};

export function resolveLocaleParam(param: string | undefined): SupportedLocale {
  if (!param) return DEFAULT_LOCALE;
  const clean = param.replace(/^\/|\/$/g, "").toLowerCase();
  return (SUPPORTED_LOCALES as readonly string[]).includes(clean)
    ? (clean as SupportedLocale)
    : DEFAULT_LOCALE;
}

export function localeStaticPaths() {
  return SUPPORTED_LOCALES.map((code) => ({
    params: { locale: code === DEFAULT_LOCALE ? undefined : code },
    props: { locale: code },
  }));
}

export function localizePath(strippedPath: string, locale: SupportedLocale): string {
  const clean = strippedPath.startsWith("/") ? strippedPath : `/${strippedPath}`;
  const withSlash = clean.endsWith("/") ? clean : `${clean}/`;
  const prefix = LOCALE_CONFIGS[locale].pathPrefix;
  if (!prefix) return withSlash;
  return withSlash === "/" ? `${prefix}/` : `${prefix}${withSlash}`;
}

export function feedHref(kind: "rss" | "atom", locale: SupportedLocale, extraParams?: string): string {
  const base = kind === "rss" ? "/rss.xml" : "/atom.xml";
  const parts: string[] = [];
  if (locale !== DEFAULT_LOCALE) parts.push(`lang=${locale}`);
  if (extraParams) parts.push(extraParams);
  return parts.length ? `${base}?${parts.join("&")}` : base;
}

export function buildHreflangs(siteOrigin: string, strippedPath: string) {
  const origin = siteOrigin.replace(/\/+$/, "");
  const list = SUPPORTED_LOCALES.map((code) => ({
    hreflang: LOCALE_CONFIGS[code].hreflang,
    href: `${origin}${localizePath(strippedPath, code)}`,
  }));
  list.push({
    hreflang: "x-default",
    href: `${origin}${localizePath(strippedPath, DEFAULT_LOCALE)}`,
  });
  return list;
}

export const CANONICAL_REGIONS = ["us-west", "us-east", "eu", "jp", "sg", "hk", "au"] as const;
export type CanonicalRegion = (typeof CANONICAL_REGIONS)[number];

export const ALL_PROVIDER_SLUGS = [
  "hetzner_auction",
  "hetzner_dedicated",
  "linode",
  "vultr",
  "lightsail",
  "scaleway",
  "ovh_eco",
  "bandwagonhost",
  "openrouter",
  "deepinfra",
  "shadeform",
  "runpod",
  "esimaccess",
  "airalo",
  "porkbun",
  "cloudflare_registrar",
  "linode_infra",
  "cloudflare_infra",
] as const;
