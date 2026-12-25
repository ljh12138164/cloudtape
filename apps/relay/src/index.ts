// CloudTape Read-Only Allowlisted Overseas Relay (Cloudflare Worker)
// Deploy to Cloudflare Workers when the Go collector runs on a CN host (e.g. Beijing ECS)
// that cannot directly reach BandwagonHost, Airalo, HuggingFace Router, Vast.ai, or OpenAI Markdown docs.

export interface Env {
  RELAY_SECRET: string;
}

const ALLOWED_HOSTS = new Set([
  "bandwagonhost.com",
  "bwh81.net",
  "www.airalo.com",
  "app.esimaccess.com",
  "console.vast.ai",
  "router.huggingface.co",
  "developers.openai.com",
  "raw.githubusercontent.com",
]);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "GET" && request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    const secret = request.headers.get("X-Relay-Secret") || "";
    if (!env.RELAY_SECRET || secret !== env.RELAY_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }

    const reqUrl = new URL(request.url);
    const targetRaw = reqUrl.searchParams.get("target");
    if (!targetRaw) {
      return new Response("Missing target parameter", { status: 400 });
    }

    let target: URL;
    try {
      target = new URL(targetRaw);
    } catch {
      return new Response("Invalid target URL", { status: 400 });
    }

    if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname.toLowerCase())) {
      return new Response("Target host not allowlisted", { status: 403 });
    }

    const upstreamHeaders = new Headers({
      "User-Agent": "CloudTapeRelay/1.0 (+read-only public pricing)",
      Accept: request.headers.get("Accept") || "application/json, text/plain, */*",
      "Accept-Language": request.headers.get("Accept-Language") || "en",
    });
    if (request.method === "POST") {
      upstreamHeaders.set("Content-Type", request.headers.get("Content-Type") || "application/json");
    }

    const upstream = await fetch(target.toString(), {
      method: request.method,
      headers: upstreamHeaders,
      body: request.method === "POST" ? await request.arrayBuffer() : undefined,
      redirect: "manual",
    });

    const outHeaders = new Headers();
    for (const h of ["Content-Type", "Last-Modified", "ETag", "Cache-Control"]) {
      const v = upstream.headers.get(h);
      if (v) outHeaders.set(h, v);
    }
    outHeaders.set("X-CloudTape-Relay", "cf-worker");

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  },
};
