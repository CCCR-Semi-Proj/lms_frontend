# web 이미지: Vite 정적 빌드 → nginx(비루트, 8080)
FROM node:22.24.0-alpine3.24 AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Vite는 빌드할 때 VITE_* 값을 코드에 넣는다. real이면 MSW를 켜지 않는다(src/main.tsx).
ARG VITE_API_MODE=real
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_MODE=$VITE_API_MODE VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN pnpm build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 8080
