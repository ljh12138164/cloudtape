// CloudTape Read-Only Allowlisted Overseas Relay (Cloudflare Worker)
// Deploy to Cloudflare Workers when the Go collector runs on a CN host (e.g. Beijing ECS)
// that cannot directly reach BandwagonHost, Airalo, HuggingFace Router, Vast.ai, or OpenAI Markdown docs.

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  RELAY_SECRET: string;
  ALLOWED_IPS?: string;
  RELAY_RL?: RateLimitBinding;
  UNAUTH_RL?: RateLimitBinding;
}

const MAX_POST_BODY_BYTES = 64 * 1024;

const ALLOWED_HOSTS = new Set([
  "bandwagonhost.com",
  "bwh81.net",
  "www.airalo.com",
  "app.esimaccess.com",
  "console.vast.ai",
  "router.huggingface.co",
  "ai-gateway.vercel.sh",
  "neon.com",
  "eu.api.ovh.com",
  "developers.openai.com",
  "raw.githubusercontent.com",
  "status.cloud.google.com",
  "status.x.ai",
  "status.openai.com",
  "status.supabase.com",
  "status.perplexity.com",
  "status.flyio.net",
  "linearstatus.com",
  "bitbucket.status.atlassian.com",
  "status.twilio.com",
]);

const BASE_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (x: ArrayBufferView, y: ArrayBufferView) => boolean;
  };
  if (typeof subtle.timingSafeEqual === "function") {
    return subtle.timingSafeEqual(ba, bb);
  }
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i]! ^ bb[i]!;
  return diff === 0;
}

function isIPAllowed(clientIP: string, allowedCSV?: string): boolean {
  const raw = (allowedCSV || "").trim();
  if (!raw) return true;
  const set = new Set(raw.split(",").map((s) => s.trim()).filter(Boolean));
  return set.size === 0 || set.has(clientIP);
}

async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  const contentLen = Number(request.headers.get("Content-Length") || "0");
  if (Number.isFinite(contentLen) && contentLen > maxBytes) {
    return null;
  }
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    reader.releaseLock();
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "GET" && request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405, headers: BASE_HEADERS });
    }

    const clientIP = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!isIPAllowed(clientIP, env.ALLOWED_IPS)) {
      return new Response("Forbidden", { status: 403, headers: BASE_HEADERS });
    }

    const secret = request.headers.get("X-Relay-Secret") || "";
    const authed = Boolean(env.RELAY_SECRET) && (await timingSafeEqualStr(secret, env.RELAY_SECRET));
    if (!authed) {
      if (env.UNAUTH_RL) {
        const { success } = await env.UNAUTH_RL.limit({ key: `unauth:${clientIP}` });
        if (!success) {
          return new Response("Too Many Requests", {
            status: 429,
            headers: { ...BASE_HEADERS, "Retry-After": "60" },
          });
        }
      }
      return new Response("Unauthorized", { status: 401, headers: BASE_HEADERS });
    }

    if (env.RELAY_RL) {
      const { success } = await env.RELAY_RL.limit({ key: `auth:${clientIP}` });
      if (!success) {
        return new Response("Too Many Requests", {
          status: 429,
          headers: { ...BASE_HEADERS, "Retry-After": "60" },
        });
      }
    }

    const reqUrl = new URL(request.url);
    const targetRaw = reqUrl.searchParams.get("target");
    if (!targetRaw) {
      return new Response("Missing target parameter", { status: 400, headers: BASE_HEADERS });
    }

    let target: URL;
    try {
      target = new URL(targetRaw);
    } catch {
      return new Response("Invalid target URL", { status: 400, headers: BASE_HEADERS });
    }

    if (
      target.protocol !== "https:" ||
      (target.port !== "" && target.port !== "443") ||
      !ALLOWED_HOSTS.has(target.hostname.toLowerCase())
    ) {
      return new Response("Target host not allowlisted", { status: 403, headers: BASE_HEADERS });
    }

    let postBody: Uint8Array | undefined;
    if (request.method === "POST") {
      const bounded = await readBoundedBody(request, MAX_POST_BODY_BYTES);
      if (bounded === null) {
        return new Response("Payload Too Large", { status: 413, headers: BASE_HEADERS });
      }
      postBody = bounded;
    }

    const upstreamHeaders = new Headers({
      "User-Agent": "CloudTapeRelay/1.0 (+read-only public pricing)",
      Accept: request.headers.get("Accept") || "application/json, text/plain, */*",
      "Accept-Language": request.headers.get("Accept-Language") || "en",
    });
    if (request.method === "POST") {
      upstreamHeaders.set("Content-Type", request.headers.get("Content-Type") || "application/json");
    }

    let upstream: Response;
    try {
      upstream = await fetch(target.toString(), {
        method: request.method,
        headers: upstreamHeaders,
        body: postBody,
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (cause) {
      const timedOut = cause instanceof Error && cause.name === "TimeoutError";
      return new Response(timedOut ? "Upstream timeout" : "Upstream fetch failed", {
        status: timedOut ? 504 : 502,
        headers: BASE_HEADERS,
      });
    }

    const outHeaders = new Headers();
    for (const h of ["Content-Type", "Last-Modified", "ETag", "Cache-Control"]) {
      const v = upstream.headers.get(h);
      if (v) outHeaders.set(h, v);
    }
    outHeaders.set("X-CloudTape-Relay", "cf-worker");
    outHeaders.set("X-Content-Type-Options", "nosniff");
    outHeaders.set("X-Robots-Tag", "noindex, nofollow");

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  },
};
