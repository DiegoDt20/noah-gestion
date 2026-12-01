# Imagen de producción de NOAH TECH (Next.js + scripts de operación).
# Construir: docker compose --env-file docker/produccion.env build

FROM node:24-alpine AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencias AS compilacion
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# El build no conecta con la base ni necesita secretos reales.
RUN npm run build \
 && npx tsc next.config.ts --module esnext --target es2022 --moduleResolution bundler --skipLibCheck --outDir /tmp/config \
 && mv /tmp/config/next.config.js next.config.mjs \
 && npm prune --omit=dev --no-audit --no-fund

FROM node:24-alpine AS app
# Cliente de PostgreSQL 17 (pg_dump/pg_restore para respaldos; debe ser igual o más nuevo que el servidor).
RUN apk add --no-cache postgresql17-client tini
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 RESPALDOS_DIR=/app/respaldos
# next.config compilado a JavaScript: en producción no se instala TypeScript.
COPY --from=compilacion --chown=node:node /app/package.json /app/next.config.mjs ./
COPY --from=compilacion --chown=node:node /app/node_modules ./node_modules
COPY --from=compilacion --chown=node:node /app/.next ./.next
COPY --from=compilacion --chown=node:node /app/public ./public
COPY --from=compilacion --chown=node:node /app/lib ./lib
COPY --from=compilacion --chown=node:node /app/scripts ./scripts
COPY --from=compilacion --chown=node:node /app/db ./db
COPY --chown=node:node docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 755 /usr/local/bin/entrypoint.sh && mkdir -p /app/respaldos && chown node:node /app/respaldos
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/entrypoint.sh"]
CMD ["app"]
