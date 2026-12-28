import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopySnippetProps {
  title: string;
  code: string;
  copyLabel: string;
  copiedLabel: string;
}

export function CopySnippet({ title, code, copyLabel, copiedLabel }: CopySnippetProps) {
  const [resolvedCode, setResolvedCode] = useState(code);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost") &&
      code.includes("https://cloud.ljhboard.cn")
    ) {
      setResolvedCode(code.replaceAll("https://cloud.ljhboard.cn", window.location.origin));
    }
  }, [code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(resolvedCode);
      setCopied(true);
      try {
        (window as unknown as { umami?: { track?: (e: string, d?: Record<string, string>) => void } }).umami?.track?.("copy_mcp", { title });
      } catch {}
      window.setTimeout(() => setCopied(false), 1600);
    } catch {}
  };

  return (
    <div className="code-card">
      <div className="code-card-head">
        <span>{title}</span>
        <button type="button" className="btn-ghost btn-compact" onClick={handleCopy}>
          {copied ? <Check size={12.5} aria-hidden="true" /> : <Copy size={12.5} aria-hidden="true" />}
          <span>{copied ? copiedLabel : copyLabel}</span>
        </button>
      </div>
      <pre><code>{resolvedCode}</code></pre>
    </div>
  );
}
