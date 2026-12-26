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
  labels: {
    searchShortcut: string;
    searchHint?: string;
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
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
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
  }, []);

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
        <button
          type="button"
          className="ct-search-trigger"
          onClick={() => setCmdOpen(true)}
          aria-label={labels.searchHint || labels.searchShortcut}
          title={`${labels.searchShortcut} (Ctrl+K / /)`}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
            <Search size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span className="btn-text-hide-sm" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {labels.searchHint || labels.searchShortcut}
            </span>
          </span>
          <kbd className="ct-kbd btn-text-hide-sm" aria-hidden="true">⌘K</kbd>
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

      {mounted &&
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
