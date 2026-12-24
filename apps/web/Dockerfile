FROM node:22-alpine AS builder
WORKDIR /workspace
RUN corepack enable
COPY .npmrc package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/relay/package.json apps/relay/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm --filter @cloudtape/web install --frozen-lockfile
COPY apps/web apps/web
ARG PUBLIC_SITE_URL="https://cloud.ljhboard.cn"
ARG BUILD_API_BASE="http://127.0.0.1:8090"
ARG GOOGLE_SITE_VERIFICATION=""
ARG BING_SITE_VERIFICATION=""
ARG BAIDU_SITE_VERIFICATION=""
ENV PUBLIC_SITE_URL=$PUBLIC_SITE_URL
ENV BUILD_API_BASE=$BUILD_API_BASE
ENV GOOGLE_SITE_VERIFICATION=$GOOGLE_SITE_VERIFICATION
ENV BING_SITE_VERIFICATION=$BING_SITE_VERIFICATION
ENV BAIDU_SITE_VERIFICATION=$BAIDU_SITE_VERIFICATION
RUN pnpm --filter @cloudtape/web build

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /workspace/apps/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
