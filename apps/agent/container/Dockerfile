FROM docker.io/cloudflare/sandbox:1.0.3 AS sandbox-tools

FROM node:22-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates python3 python3-pip ripgrep coreutils util-linux procps \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable \
    && useradd --create-home carl \
    && mkdir /workspace \
    && git config --system --add safe.directory /workspace/repo
COPY --from=sandbox-tools /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim
COPY checkout.py run-session.py /usr/local/lib/carl/
CMD ["sleep", "infinity"]
