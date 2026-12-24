import { Rss } from "lucide-react";
import { feedHref, type SupportedLocale } from "@/i18n/locales";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeToggle } from "./ThemeToggle";

interface HeaderControlsProps {
  locale: SupportedLocale;
  strippedPath: string;
  labels: {
    langLabel: string;
    langMenuAria: string;
    themeAria: string;
    themeLight: string;
    themeSystem: string;
    themeDark: string;
    rss: string;
  };
}

export function HeaderControls({ locale, strippedPath, labels }: HeaderControlsProps) {
  return (
    <div className="topbar-actions">
      <LocaleSwitcher
        locale={locale}
        strippedPath={strippedPath}
        langLabel={labels.langLabel}
        menuAria={labels.langMenuAria}
      />
      <ThemeToggle
        ariaLabel={labels.themeAria}
        lightLabel={labels.themeLight}
        systemLabel={labels.themeSystem}
        darkLabel={labels.themeDark}
      />
      <a
        className="btn-primary btn-compact"
        href={feedHref("rss", locale)}
        target="_blank"
        rel="noopener"
        aria-label={labels.rss}
        title="RSS 2.0"
      >
        <Rss size={13} aria-hidden="true" />
        <span className="btn-text-hide-sm">{labels.rss}</span>
      </a>
    </div>
  );
}
