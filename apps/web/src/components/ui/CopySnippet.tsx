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
    if (code.includes("cloudtape.example.com") && typeof window !== "undefined") {
      setResolvedCode(code.replaceAll("https://cloudtape.example.com", window.location.origin));
    }
  }, [code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(resolvedCode);
      setCopied(true);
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
