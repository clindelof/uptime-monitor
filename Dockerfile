FROM node:22.19.0-alpine AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:22.19.0-alpine
RUN addgroup -S monitor && adduser -S monitor -G monitor && mkdir -p /app/data /app/reports && chown -R monitor:monitor /app
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --chown=monitor:monitor package.json config.no-alerts.example.yaml ./
COPY --chown=monitor:monitor src ./src
USER monitor
VOLUME ["/app/data", "/app/reports"]
ENTRYPOINT ["node", "src/cli.js"]
CMD ["--config", "config.no-alerts.example.yaml", "--daemon"]
