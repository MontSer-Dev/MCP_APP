# Development containers for MCP App (Plan V5, Part 0, tasks T1a and T1b).
# Security configuration: changes require explicit approval from the project owner (see CLAUDE.md).
# Debian package versions are not pinned (accepted trade-off, see odd/tasks/parte-00-entorno.md).

# Official Node.js 26 "Lithium" LTS on Debian trixie (slim), pinned by digest. Shared by both targets.
FROM node:26-trixie-slim@sha256:e6bedef217677b276c591795e169840edd9096dbf13f29df8ef8d1856b8820bc AS base

# Egress firewall (T1b). The only container with NET_ADMIN; "dev" shares its network namespace.
FROM base AS firewall
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        dnsmasq-base \
        ipset \
        iptables \
    && rm -rf /var/lib/apt/lists/* \
    && (id -u dnsmasq >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin dnsmasq)
COPY firewall/init-firewall.sh /usr/local/bin/init-firewall.sh
RUN chmod 0755 /usr/local/bin/init-firewall.sh
CMD ["/usr/local/bin/init-firewall.sh"]

# Development container (T1a).
FROM base AS dev
# Minimal tooling. Deliberately NOT installed: sudo (no privilege escalation inside the container),
# openssh-client, iptables (network rules live in the firewall container).
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        git \
        postgresql-client \
    && rm -rf /var/lib/apt/lists/*

# Agent tooling (T1c), installed as root so the node user (and the agent) cannot modify it.
# Exact versions approved in odd/tasks/parte-00-entorno.md (L19-L21). Updates are disabled.
RUN npm install -g @anthropic-ai/claude-code@2.1.311 \
    && npm cache clean --force
ADD --checksum=sha256:1f72ca13b32e87cb7f65b29e7fae6df4490b53d69d4763cdf23e944165880cd6 \
    https://github.com/Gentleman-Programming/gentle-ai/releases/download/v4.4.0/gentle-ai_4.4.0_linux_amd64.tar.gz \
    /tmp/gentle-ai.tar.gz
ADD --checksum=sha256:bc1acef625f16923b2ba548e0c911996b30d65c7c7cf15e949ecbc58136b127b \
    https://github.com/Gentleman-Programming/engram/releases/download/v3.7.1/engram_3.7.1_linux_amd64.tar.gz \
    /tmp/engram.tar.gz
# Secret scanner for the pre-commit gate (T5), same version as the host.
ADD --checksum=sha256:551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb \
    https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz \
    /tmp/gitleaks.tar.gz
RUN tar -xzf /tmp/gentle-ai.tar.gz -C /usr/local/bin gentle-ai \
    && tar -xzf /tmp/engram.tar.gz -C /usr/local/bin engram \
    && tar -xzf /tmp/gitleaks.tar.gz -C /usr/local/bin gitleaks \
    && chown root:root /usr/local/bin/gentle-ai /usr/local/bin/engram /usr/local/bin/gitleaks \
    && chmod 0755 /usr/local/bin/gentle-ai /usr/local/bin/engram /usr/local/bin/gitleaks \
    && rm /tmp/gentle-ai.tar.gz /tmp/engram.tar.gz /tmp/gitleaks.tar.gz

# Claude Code managed settings: highest precedence, owned by root, read-only for the node user.
COPY claude/managed-settings.json /etc/claude-code/managed-settings.json
RUN chmod 0755 /etc/claude-code && chmod 0644 /etc/claude-code/managed-settings.json

# node_modules and the container git directory live in named volumes; creating the paths here makes
# those volumes owned by the node user when Docker first creates them.
RUN mkdir -p /workspace/node_modules /workspace/.git \
    && chown -R node:node /workspace

USER node
# Gentle-AI uses the pinned Engram binary: no download, no go install, no PATH changes.
ENV GENTLE_AI_ENGRAM_BIN=/usr/local/bin/engram
# Telemetry off first, then only the approved components (L21). The result lands in /home/node,
# which is copied into the "home" volume the first time that volume is created.
RUN gentle-ai telemetry disable \
    && gentle-ai install --agent claude-code --scope global --components persona,engram,skills
WORKDIR /workspace
