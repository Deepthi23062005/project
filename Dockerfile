FROM oven/bun:1-alpine

ENV NODE_ENV=production
WORKDIR /app

# Install only production dependencies, exactly as pinned in bun.lock
# (cached unless package.json or bun.lock changes)
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Copy application source
COPY . .

# Run as the unprivileged "bun" user that ships with the image
USER bun

EXPOSE 3000

CMD ["bun", "backend/server.ts"]