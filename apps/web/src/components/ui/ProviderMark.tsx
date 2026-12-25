import { getProviderBrand } from "@/lib/providerBrands";

interface ProviderMarkProps {
  slug?: string;
  name?: string;
  size?: "sm" | "md" | "lg" | "dot";
}

export function ProviderMark({ slug, name, size = "md" }: ProviderMarkProps) {
  const b = getProviderBrand(slug, name);
  if (size === "dot") {
    return <span className="prov-dot" style={{ background: b.bg }} aria-hidden="true" />;
  }
  return (
    <span className={`prov-mark prov-mark-${size}`} aria-hidden="true">
      {b.abbr}
    </span>
  );
}
