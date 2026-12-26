import http from "node:http";
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

const DEV_API_PREFIXES = [
  "/api/",
  "/rss.xml",
  "/feed.xml",
  "/atom.xml",
  "/feed.atom",
  "/data/",
  "/llms.txt",
  "/llms-full.txt",
  "/indexnow-key.txt",
  "/health",
];
const DEV_API_RE = /^\/(?:mcp(?:\/server-card)?|sitemap(?:-(?:en|zh|ja|ko|es|de))?\.xml)(?:\?|$)/;

/** Proxy backend routes at index 0 BEFORE Astro's trailingSlash dev middleware returns 404 on non-slash API paths. */
function devBackendProxyPlugin() {
  return {
    name: "cloudtape-dev-backend-proxy",
    configureServer(server) {
      const handle = (req, res, next) => {
        const url = req.url || "";
        const match = DEV_API_PREFIXES.some((p) => url.startsWith(p)) || DEV_API_RE.test(url);
        if (!match) return next();
        const proxyReq = http.request(
          {
            hostname: "127.0.0.1",
            port: 8090,
            path: url,
            method: req.method,
            headers: { ...req.headers, host: "127.0.0.1:8090" },
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
            proxyRes.pipe(res, { end: true });
          },
        );
        proxyReq.on("error", () => {
          if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
          res.end("Local Go API unavailable on 127.0.0.1:8090");
        });
        req.pipe(proxyReq, { end: true });
      };
      return () => {
        server.middlewares.stack.unshift({ route: "", handle });
      };
    },
  };
}

export default defineConfig({
  output: "static",
  site: process.env.PUBLIC_SITE_URL || "https://cloud.ljhboard.cn",
  trailingSlash: "always",
  integrations: [react()],
  build: {
    assets: "_astro",
    inlineStylesheets: "always",
  },
  vite: {
    plugins: [devBackendProxyPlugin()],
  },
});
