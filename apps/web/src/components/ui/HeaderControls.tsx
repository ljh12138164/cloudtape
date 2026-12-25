import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import type { SupportedLocale } from "@/i18n/locales";
import { CommandSearch, type CommandSearchLabels } from "./CommandSearch";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeToggle } from "./ThemeToggle";

const SEARCH_OPEN_EVENT = "cloudtape:open-search";

interface HeaderControlsProps {
  locale: SupportedLocale;
  strippedPath: string;
  variant?: "topbar" | "rail";
  enableGlobalKeys?: boolean;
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

export function HeaderControls({
  locale,
  strippedPath,
  variant = "topbar",
  enableGlobalKeys = false,
  labels,
}: HeaderControlsProps) {
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (!enableGlobalKeys) return;
    const onOpen = () => setCmdOpen(true);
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
    window.addEventListener(SEARCH_OPEN_EVENT, onOpen);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(SEARCH_OPEN_EVENT, onOpen);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [enableGlobalKeys]);

  const triggerSearch = () => {
    if (enableGlobalKeys) setCmdOpen(true);
    else window.dispatchEvent(new CustomEvent(SEARCH_OPEN_EVENT));
  };

  if (variant === "rail") {
    return (
      <div className="rail-footer">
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
    );
  }

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
        <button
          type="button"
          className="ct-search-trigger"
          onClick={triggerSearch}
          aria-label={`${labels.searchShortcut} (Ctrl+K)`}
          title={`${labels.searchShortcut} (Ctrl+K / /)`}
        >
          <Search size={13} aria-hidden="true" />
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

      {enableGlobalKeys && mounted &&
        createPortal(
          <CommandSearch
            open={cmdOpen}
            onClose={() => setCmdOpen(false)}
            locale={locale}
            labels={labels.search}
          />,
          document.body,
        )}
    </>
  );
}
