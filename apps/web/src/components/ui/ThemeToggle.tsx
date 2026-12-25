import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type ThemeMode = "light" | "system" | "dark";
const STORAGE_KEY = "cloudtape-theme";

function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  const resolved =
    mode === "light" || mode === "dark"
      ? mode
      : window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  root.setAttribute("data-theme-switching", "");
  root.setAttribute("data-theme", resolved);
  root.style.colorScheme = resolved;
  // Force style flush while transitions are disabled so every element snaps cleanly in one frame.
  void root.offsetHeight;
  window.requestAnimationFrame(() => root.removeAttribute("data-theme-switching"));
}

interface ThemeToggleProps {
  ariaLabel: string;
  lightLabel: string;
  systemLabel: string;
  darkLabel: string;
}

export function ThemeToggle({ ariaLabel, lightLabel, systemLabel, darkLabel }: ThemeToggleProps) {
  const [mode, setMode] = useState<ThemeMode>("light");

  useEffect(() => {
    let saved: ThemeMode = "light";
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === "light" || raw === "dark" || raw === "system") saved = raw;
    } catch {}
    setMode(saved);
    applyTheme(saved);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (mode === "system") applyTheme("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mode]);

  const selectMode = (next: ThemeMode) => {
    setMode(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  };

  const options: Array<{ value: ThemeMode; label: string; Icon: typeof Sun }> = [
    { value: "light", label: lightLabel, Icon: Sun },
    { value: "system", label: systemLabel, Icon: Monitor },
    { value: "dark", label: darkLabel, Icon: Moon },
  ];

  return (
    <div className="ct-theme-group" role="group" aria-label={ariaLabel}>
      {options.map(({ value, label, Icon }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            className="ct-theme-opt"
            data-active={active ? "true" : "false"}
            aria-label={label}
            aria-pressed={active}
            title={label}
            onClick={() => selectMode(value)}
          >
            <Icon size={13.5} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
