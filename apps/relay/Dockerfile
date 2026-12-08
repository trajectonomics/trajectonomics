# The sync relay: one Bun bundle of apps/relay/src/bun/cli.ts on the pinned Bun runtime.
# Build from the repository root: docker build -f apps/relay/Dockerfile -t trajectonomics-relay .

FROM oven/bun:1.4.4@sha256:1d22548f177f4ff38e0c15baa3c2c46c6c2060ba2d1bc573bb4720b407548f1d AS build
WORKDIR /src
COPY . .
# The hoisted linker: the default isolated install over a COPYed tree leaves most packages empty
# (bun 1.4.4 on overlayfs), so tsdown is missing and the build fails.
RUN bun install --frozen-lockfile --ignore-scripts --linker=hoisted \
 && bun run --cwd packages/sync-core build \
 && mkdir -p /out \
 && bun build apps/relay/src/bun/cli.ts --target=bun --outfile /out/relay.js \
 && RELAY_DATA=/tmp/relay-check RELAY_PORT=0 timeout 5 bun /out/relay.js serve; test $? -eq 124

FROM oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4

LABEL org.opencontainers.image.source="https://github.com/trajectonomics/trajectonomics" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.title="trajectonomics-relay"

WORKDIR /app
COPY --from=build /out/relay.js /app/relay.js
RUN mkdir /data && chown bun:bun /data

# Off loopback the server refuses to start without RELAY_TOKEN, so a token is required to run it.
ENV RELAY_HOST=0.0.0.0 RELAY_PORT=8787 RELAY_DATA=/data
VOLUME /data
EXPOSE 8787

HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:' + (process.env.RELAY_PORT || 8787) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

USER bun
ENTRYPOINT ["bun", "/app/relay.js"]
CMD ["serve"]
