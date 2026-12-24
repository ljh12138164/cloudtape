import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import type { SupportedLocale } from "@/i18n/locales";
import { CommandSearch, type CommandSearchLabels } from "./CommandSearch";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeToggle } from "./ThemeToggle";

interface HeaderControlsProps {
  locale: SupportedLocale;
  strippedPath: string;
  labels: {
    searchShortcut: string;
    langLabel: string;
    langMenuAria: string;
    themeAria: string;
    themeLight: string;
    themeSystem: string;
    themeDark: string;
    search: CommandSearchLabels;
  };
}

export function HeaderControls({ locale, strippedPath, labels }: HeaderControlsProps) {
  const [cmdOpen, setCmdOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCmdOpen((prev) => !prev);
        return;
      }
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        ) {
          return;
        }
        event.preventDefault();
        setCmdOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <div className="topbar-actions">
        <button
          type="button"
          className="ct-search-trigger"
          onClick={() => setCmdOpen(true)}
          aria-label={`${labels.searchShortcut} (Ctrl+K)`}
          title={`${labels.searchShortcut} (Ctrl+K / /)`}
        >
          <Search size={13.5} aria-hidden="true" />
          <span className="btn-text-hide-sm">{labels.searchShortcut}</span>
          <kbd className="ct-kbd btn-text-hide-sm">⌘K</kbd>
        </button>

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
      </div>

      <CommandSearch
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        locale={locale}
        labels={labels.search}
      />
    </>
  );
}
