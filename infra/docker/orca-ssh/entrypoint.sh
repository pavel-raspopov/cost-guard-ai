#!/usr/bin/env bash
set -euo pipefail

# Runs as the non-root `orca` user inside the container.
mkdir -p "$HOME/.ssh" /workspace/cost-guard-ai
chmod 700 "$HOME/.ssh"

# Per-workspace public key is passed only as an ephemeral container env var.
if [ -n "${ORCA_SSH_PUBLIC_KEY:-}" ]; then
  printf '%s\n' "$ORCA_SSH_PUBLIC_KEY" > "$HOME/.ssh/authorized_keys"
  chmod 600 "$HOME/.ssh/authorized_keys"
fi

# Generate unique SSH host keys on this container's first start and keep them
# in the container's writable layer for its lifetime. The base/auth images
# never contain host keys.
if [ ! -f "$HOME/.ssh/ssh_host_ed25519_key" ]; then
  ssh-keygen -q -t ed25519 -N '' -C 'orca-local-docker-host' -f "$HOME/.ssh/ssh_host_ed25519_key"
fi
chmod 600 "$HOME/.ssh/ssh_host_ed25519_key" 2>/dev/null || true
chmod 644 "$HOME/.ssh/ssh_host_ed25519_key.pub" 2>/dev/null || true

# Allow explicit one-off commands (e.g. docker run ... bash) while keeping
# sshd as the default entrypoint for workspaces.
if [ "$#" -gt 0 ]; then
  exec "$@"
fi

exec /usr/sbin/sshd -D -e
