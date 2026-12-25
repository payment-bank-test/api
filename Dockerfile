# syntax=docker/dockerfile:1
#
#   docker build -t api .                  # imagen de Lambda (la que se despliega)
#   docker build --target local -t api .   # servidor HTTP, el que levanta docker compose

# La compilación es igual en cualquier arquitectura: corre en la de quien construye.
FROM --platform=$BUILDPLATFORM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
ENV CI=true
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY scripts/bundle.mts ./scripts/
ARG GIT_SHA=local
RUN pnpm build && GITHUB_SHA="$GIT_SHA" node scripts/bundle.mts

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS prod-deps
WORKDIR /app
ENV CI=true
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS local
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

# La última etapa es la que se despliega: la base oficial y un solo archivo.
FROM public.ecr.aws/lambda/nodejs:24@sha256:7614fb6a59bdd56e29b23f0fc05cf6a260e5553f7359ca38961e267d8aa01525 AS lambda
COPY --from=build /app/dist-lambda/index.js ${LAMBDA_TASK_ROOT}/index.js
# Lambda ignora USER y ejecuta con su propio usuario sin privilegios.
# nosemgrep: dockerfile.security.missing-user.missing-user
CMD ["index.handler"]
