# syntax=docker/dockerfile:1

# --- build stage ----------------------------------------------------------
# glibc, not musl: the lockfile pins rolldown's linux-x64-gnu native binding.
FROM node:22-bookworm-slim AS builder

ENV NUXT_TELEMETRY_DISABLED=1 \
    CI=true

WORKDIR /src

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --legacy-peer-deps

COPY . .
RUN npm run generate \
    && node scripts/csp-hashes.mjs .output/public /src/csp-inline-hashes.conf

# --- test stage -----------------------------------------------------------
FROM builder AS test
CMD ["npm", "run", "test"]

# --- runtime stage --------------------------------------------------------
FROM nginx:alpine AS runtime

RUN addgroup -g 10001 -S app \
    && adduser -u 10001 -S -G app app \
    && rm -f /etc/nginx/conf.d/default.conf

COPY --from=builder /src/.output/public /usr/share/nginx/html
COPY --from=builder /src/csp-inline-hashes.conf /etc/nginx/csp-inline-hashes.conf
COPY nginx.conf /etc/nginx/nginx.conf
COPY security-headers.conf /etc/nginx/security-headers.conf

USER 10001:10001
EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
