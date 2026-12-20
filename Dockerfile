FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi; \
    npm ci --omit=dev --ignore-scripts --no-fund --no-audit \
 && install -d -m 0700 -o node -g node /data /vault /snapshots
COPY LICENSE ./
COPY src ./src
COPY console ./console
COPY scripts ./scripts
RUN chmod -R a+rX src console scripts LICENSE package.json package-lock.json
RUN install -m 0755 scripts/console-key.mjs /usr/local/bin/anf-key
ENV NODE_ENV=production
USER node
EXPOSE 8080
HEALTHCHECK --interval=20s --timeout=5s --start-period=45s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:8080/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","scripts/coolify.mjs"]
