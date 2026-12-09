FROM node:24-alpine AS builder

WORKDIR /usr/src/app

COPY . .

# Install the lockfile EXACTLY (not a re-resolve). `npm install` can drift the
# transitive tree — notably it re-hoisted @prisma/dev's older query-plan-executor
# over the 7.8.0 the runtime needs, which imports @prisma/client-runtime-utils/dist
# (gone in 7.8.0) and crashed at query time. The lockfile pins the correct tree;
# `npm ci` reproduces it bit-for-bit. The package.json `overrides` enforce it too.
RUN npm ci

# Generate the Prisma client BEFORE the build: `nest build` type-checks against
# `@prisma/client`, whose model/`Prisma` types only exist after generation.
RUN DATABASE_URL=none npx prisma generate

RUN npm run build

# Production packages only, for the runtime image. The client is generated here
# at build time, not on every boot, where it delayed app.listen and tripped the
# ECS/ALB health checks before the server came up.
FROM node:24-alpine AS prod-deps

WORKDIR /usr/src/app

COPY package*.json prisma.config.ts ./
COPY prisma ./prisma/
RUN npm ci --omit=dev
RUN DATABASE_URL=none npx prisma generate

FROM node:24-alpine

# tini passes ECS's stop signal on to node. Running as the first process, node
# would ignore SIGTERM (the app sets no handler) until ECS killed it 30s later.
# Nothing at runtime uses a package manager, so those come out.
RUN apk add --no-cache tini \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*

# Amazon's RDS certificate authorities, so node-postgres can verify the
# database's certificate. Node doesn't trust them by default.
ADD https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /etc/ssl/rds-global-bundle.pem
RUN chmod 644 /etc/ssl/rds-global-bundle.pem
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/rds-global-bundle.pem

COPY --from=prod-deps /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/package*.json ./
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/prisma ./prisma/
COPY --from=builder /usr/src/app/prisma.config.ts ./

COPY entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/entrypoint.sh

# Run as the base image's unprivileged user. The app files stay owned by root,
# so the process can read them but not change them.
USER node

EXPOSE 8080
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/entrypoint.sh"]
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node dist/prisma/seed.js && exec node dist/src/main"]