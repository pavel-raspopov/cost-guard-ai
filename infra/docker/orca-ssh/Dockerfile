# Base image for Orca's local-docker per-workspace environment recipe.
# Build context: infra/docker/orca-ssh/
# Build: docker build -f infra/docker/orca-ssh/Dockerfile -t costguard-orca-local-docker-base:latest infra/docker/orca-ssh
FROM node:24-bookworm

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LOCAL_DOCKER_CONTAINER=1 \
    COREPACK_HOME=/usr/local/share/corepack

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      git \
      openssh-client \
      openssh-server \
      procps \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --shell /bin/bash orca

# pnpm 11 via corepack (matches packageManager in package.json). Keep the
# corepack cache world-readable so the non-root `orca` user can run pnpm.
RUN corepack enable \
 && corepack prepare pnpm@11.24.0 --activate \
 && chmod -R a+rX /usr/local/share/corepack
ENV COREPACK_DEFAULT_TO_LATEST=0

# OpenCode CLI (coding agent run inside workspaces). Login state is created
# later in the interactive auth container and committed into the auth image;
# it is never baked into this base image.
RUN npm install -g @opencode/cli@2.6.7 \
 && opencode --version

RUN mkdir -p /run/sshd /workspace/cost-guard-ai /home/orca/.ssh \
 && printf '%s\n' \
      'Port 22' \
      'HostKey /home/orca/.ssh/ssh_host_ed25519_key' \
      'PidFile /home/orca/.ssh/sshd.pid' \
      'PermitRootLogin no' \
      'AllowUsers orca' \
      'PasswordAuthentication no' \
      'KbdInteractiveAuthentication no' \
      'PubkeyAuthentication yes' \
      'AuthorizedKeysFile .ssh/authorized_keys' \
      'StrictModes yes' \
      'AcceptEnv GH_TOKEN GITHUB_TOKEN' \
      'UsePAM no' \
      'PrintMotd no' \
      > /etc/ssh/sshd_config.d/orca-local-docker.conf \
 && { grep -q '^Include /etc/ssh/sshd_config.d/' /etc/ssh/sshd_config \
      || sed -i '1i Include /etc/ssh/sshd_config.d/*.conf' /etc/ssh/sshd_config; } \
 && chown -R orca:orca /home/orca /workspace \
 && chmod 700 /home/orca/.ssh

COPY entrypoint.sh /usr/local/bin/orca-docker-ssh-entrypoint
RUN chmod 755 /usr/local/bin/orca-docker-ssh-entrypoint

# Never bake host keys into the base or auth images; each container generates
# unique keys on first start via the entrypoint.
RUN rm -f /etc/ssh/ssh_host_* \
      /home/orca/.ssh/ssh_host_* \
      /home/orca/.ssh/authorized_keys

ENV HOME=/home/orca
USER orca
WORKDIR /workspace
EXPOSE 22
ENTRYPOINT ["/usr/local/bin/orca-docker-ssh-entrypoint"]
