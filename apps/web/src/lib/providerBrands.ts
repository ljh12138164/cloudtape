export interface ProviderBrand {
  abbr: string;
  bg: string;
  fg: string;
  shortName: string;
}

const DEFAULT_BRAND: ProviderBrand = {
  abbr: "CL",
  bg: "#334155",
  fg: "#ffffff",
  shortName: "Cloud",
};

export const PROVIDER_BRANDS: Record<string, ProviderBrand> = {
  lightsail: { abbr: "LS", bg: "#232f3e", fg: "#ffffff", shortName: "Lightsail" },
  scaleway: { abbr: "SC", bg: "#4f0599", fg: "#ffffff", shortName: "Scaleway" },
  vultr: { abbr: "V", bg: "#007bfc", fg: "#ffffff", shortName: "Vultr" },
  linode: { abbr: "LN", bg: "#00a95c", fg: "#ffffff", shortName: "Linode" },
  linode_infra: { abbr: "LN", bg: "#059669", fg: "#ffffff", shortName: "Linode DB" },
  bandwagonhost: { abbr: "BW", bg: "#e11d48", fg: "#ffffff", shortName: "Bandwagon" },
  hetzner_auction: { abbr: "HZ", bg: "#d50c2d", fg: "#ffffff", shortName: "Hetzner SB" },
  hetzner_dedicated: { abbr: "HZ", bg: "#b91c1c", fg: "#ffffff", shortName: "Hetzner" },
  ovh_vps: { abbr: "OV", bg: "#000e9c", fg: "#ffffff", shortName: "OVH VPS" },
  ovh_eco: { abbr: "OV", bg: "#123f6d", fg: "#ffffff", shortName: "OVH Eco" },
  verda_vps: { abbr: "VD", bg: "#0f766e", fg: "#ffffff", shortName: "Verda CPU" },
  azure_vms: { abbr: "AZ", bg: "#0078d4", fg: "#ffffff", shortName: "Azure VMs" },
  digitalocean: { abbr: "DO", bg: "#0080ff", fg: "#ffffff", shortName: "DigitalOcean" },
  digitalocean_gpu: { abbr: "DO", bg: "#0069d9", fg: "#ffffff", shortName: "DO GPU" },
  oci: { abbr: "OC", bg: "#c74634", fg: "#ffffff", shortName: "Oracle OCI" },
  oci_gpu: { abbr: "OC", bg: "#9a3412", fg: "#ffffff", shortName: "OCI GPU" },
  fly_io: { abbr: "FL", bg: "#7c3aed", fg: "#ffffff", shortName: "Fly.io" },
  openrouter: { abbr: "OR", bg: "#4f46e5", fg: "#ffffff", shortName: "OpenRouter" },
  deepinfra: { abbr: "DI", bg: "#0284c7", fg: "#ffffff", shortName: "DeepInfra" },
  huggingface_router: { abbr: "HF", bg: "#d97706", fg: "#ffffff", shortName: "HF Router" },
  chutes: { abbr: "CH", bg: "#059669", fg: "#ffffff", shortName: "Chutes AI" },
  requesty: { abbr: "RQ", bg: "#6366f1", fg: "#ffffff", shortName: "Requesty" },
  vercel_ai_gateway: { abbr: "VG", bg: "#111827", fg: "#ffffff", shortName: "Vercel AI GW" },
  runpod: { abbr: "RP", bg: "#7c3aed", fg: "#ffffff", shortName: "RunPod" },
  shadeform: { abbr: "SF", bg: "#0d9488", fg: "#ffffff", shortName: "Shadeform" },
  vast_ai: { abbr: "VA", bg: "#2563eb", fg: "#ffffff", shortName: "Vast.ai" },
  verda_gpu: { abbr: "VD", bg: "#115e59", fg: "#ffffff", shortName: "Verda GPU" },
  aquanode: { abbr: "AQ", bg: "#0369a1", fg: "#ffffff", shortName: "Aquanode" },
  esimaccess: { abbr: "EA", bg: "#ea580c", fg: "#ffffff", shortName: "eSIM Access" },
  airalo: { abbr: "AR", bg: "#0891b2", fg: "#ffffff", shortName: "Airalo" },
  roamdune: { abbr: "RD", bg: "#d97706", fg: "#ffffff", shortName: "Roamdune" },
  porkbun: { abbr: "PB", bg: "#db2777", fg: "#ffffff", shortName: "Porkbun" },
  cloudflare_registrar: { abbr: "CF", bg: "#f38020", fg: "#ffffff", shortName: "CF Registrar" },
  ovh_domain: { abbr: "OV", bg: "#0050d7", fg: "#ffffff", shortName: "OVH Domains" },
  namesilo: { abbr: "NS", bg: "#1d4ed8", fg: "#ffffff", shortName: "NameSilo" },
  cloudflare_infra: { abbr: "CF", bg: "#ea580c", fg: "#ffffff", shortName: "CF R2/D1" },
  cloudflare_workers: { abbr: "CF", bg: "#f97316", fg: "#ffffff", shortName: "CF Workers" },
  bunny_net: { abbr: "BN", bg: "#ff6b00", fg: "#ffffff", shortName: "Bunny.net" },
  neon: { abbr: "NE", bg: "#00e599", fg: "#0f172a", shortName: "Neon DB" },
};

export function getProviderBrand(slug?: string, name?: string): ProviderBrand {
  if (slug && PROVIDER_BRANDS[slug]) return PROVIDER_BRANDS[slug]!;
  const low = (name || slug || "").trim().toLowerCase();
  if (low) {
    if (low.includes("hetzner") && (low.includes("auction") || low.includes("sb") || low.includes("börse"))) return PROVIDER_BRANDS.hetzner_auction!;
    if (low.includes("hetzner")) return PROVIDER_BRANDS.hetzner_dedicated!;
    if (low.includes("cloudflare") && (low.includes("r2") || low.includes("d1") || low.includes("infra"))) return PROVIDER_BRANDS.cloudflare_infra!;
    if (low.includes("cloudflare")) return PROVIDER_BRANDS.cloudflare_registrar!;
    if (low.includes("linode") && (low.includes("db") || low.includes("infra") || low.includes("storage"))) return PROVIDER_BRANDS.linode_infra!;
    for (const [k, v] of Object.entries(PROVIDER_BRANDS)) {
      const base = k.split("_")[0]!;
      if (base.length >= 4 && low.includes(base)) return v;
    }
  }
  const clean = (name || slug || "CL").trim();
  const abbr = clean.slice(0, 2).toUpperCase();
  return { ...DEFAULT_BRAND, abbr, shortName: clean };
}
