import { defineConfig } from "astro/config";
import react from "@astrojs/react";

export default defineConfig({
  output: "static",
  site: process.env.PUBLIC_SITE_URL || "https://cloudtape.example.com",
  trailingSlash: "ignore",
  integrations: [react()],
  build: {
    assets: "_astro",
  },
  vite: {
    server: {
      proxy: {
        "/api": "http://127.0.0.1:8090",
        "/rss.xml": "http://127.0.0.1:8090",
        "/feed.xml": "http://127.0.0.1:8090",
        "/atom.xml": "http://127.0.0.1:8090",
        "/feed.atom": "http://127.0.0.1:8090",
        "/data": "http://127.0.0.1:8090",
        "/llms.txt": "http://127.0.0.1:8090",
        "^/mcp(?:/server-card)?$": "http://127.0.0.1:8090",
        "/sitemap.xml": "http://127.0.0.1:8090",
        "/health": "http://127.0.0.1:8090",
      },
    },
  },
});
