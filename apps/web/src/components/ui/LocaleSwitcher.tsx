import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, Globe } from "lucide-react";
import {
  LOCALE_CONFIGS,
  LOCALE_COOKIE_NAME,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  localizePath,
  type SupportedLocale,
} from "@/i18n/locales";

interface LocaleSwitcherProps {
  locale: SupportedLocale;
  strippedPath: string;
  langLabel: string;
  menuAria: string;
}

export function LocaleSwitcher({ locale, strippedPath, langLabel, menuAria }: LocaleSwitcherProps) {
  const activeCfg = LOCALE_CONFIGS[locale];

  const handleSelect = (code: SupportedLocale) => {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, code);
    } catch {}
    try {
      const secure = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(code)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    } catch {}
    if (code === locale) return;
    const target = localizePath(strippedPath, code);
    window.location.href = `${target}${window.location.search}${window.location.hash}`;
  };

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="ct-locale-trigger"
          aria-label={`${langLabel}: ${activeCfg.nativeLabel}`}
          title={activeCfg.nativeLabel}
        >
          <Globe size={13} aria-hidden="true" style={{ color: "var(--ink-muted)", flexShrink: 0 }} />
          <span className="mono" style={{ fontWeight: 700, fontSize: "11.5px" }}>{activeCfg.shortLabel}</span>
          <ChevronDown size={12} className="ct-select-icon" aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="ct-menu-content" aria-label={menuAria}>
          {SUPPORTED_LOCALES.map((code) => {
            const cfg = LOCALE_CONFIGS[code];
            const isCurrent = code === locale;
            return (
              <DropdownMenu.Item
                key={code}
                className="ct-menu-item"
                data-checked={isCurrent ? "true" : "false"}
                lang={cfg.htmlLang}
                onSelect={() => handleSelect(code)}
              >
                <span>{cfg.nativeLabel}</span>
                <span className="mono" style={{ fontSize: "10.5px", color: isCurrent ? "var(--accent)" : "var(--ink-muted)", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span>{cfg.shortLabel}</span>
                  {isCurrent && <Check size={12} aria-hidden="true" />}
                </span>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
