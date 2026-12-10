# moist-poll's image, deployed with moist-ops (`mm deploy moist-poll prod|dev`). State lives in
# /data (the sqlite database); secrets.json is mounted at /app/secrets.json, writable, as the
# app rewrites it when the Twitch token refreshes.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# pnpm at the version package.json names (Node no longer ships corepack).
RUN npm install -g "$(node -p 'require("./package.json").packageManager')" && \
    pnpm install --frozen-lockfile
COPY . .
# The build without its test step (CI's `test` job runs the tests): css, vendored browser
# assets, typescript. Then only the runtime dependencies stay.
RUN pnpm run build:css && node scripts/build.mjs --vendor-only && pnpm run build:node && \
    pnpm prune --prod

FROM node:26-slim
ENV NODE_ENV=production \
    ENVNAME=Live \
    BIND_PORT=3000 \
    DB_FILE=/data/db.sqlite
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY --from=build /app/views views
COPY --from=build /app/public public
# The deployment's compose file runs the container as the operator's uid; `node` is the
# fallback when it's run on its own.
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "dist/index.js"]
