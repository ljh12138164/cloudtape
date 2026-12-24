FROM node:22-alpine AS builder
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/web/package.json apps/web/package.json
RUN pnpm --filter @cloudtape/web install --frozen-lockfile
COPY apps/web apps/web
ARG PUBLIC_API_BASE=""
ARG PUBLIC_SITE_URL="https://cloudtape.example.com"
ENV PUBLIC_API_BASE=$PUBLIC_API_BASE
ENV PUBLIC_SITE_URL=$PUBLIC_SITE_URL
RUN pnpm --filter @cloudtape/web build

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /workspace/apps/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
