# CostGuard AI

> The Precise Ledger — AI token & SaaS subscription budget tracker.

A personal/portfolio tool that consolidates AI spending (OpenRouter) and recurring developer-subscription costs into **one ledger**, forecasts overspend, and pushes **Telegram alerts** before budgets break — served by a live **web dashboard** and a **Telegram Mini App**.

## Stack

| Layer                 | Choice                                                                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo              | pnpm workspaces + Turborepo                                                                                                                               |
| Web                   | Angular 22 (standalone, **zoneless**, signals), Tailwind CSS v4 tokens                                                                                    |
| API                   | NestJS 12 (ESM), zod-validated DTOs, Swagger/OpenAPI                                                                                                      |
| Data                  | PostgreSQL 17 + Drizzle ORM (`drizzle-kit` migrations)                                                                                                    |
| Telegram              | `@telegram-apps/sdk` 3.x (Mini App) · grammY (bot alerts)                                                                                                 |
| Money                 | integer µUSD (micro-dollars) everywhere, via `@costguard/shared`                                                                                          |
| Quality               | Vitest 4, oxlint, Prettier, TS strict                                                                                                                     |
| Delivery              | Docker Compose (dev + prod), k8s manifests (kubeconform-validated), GitHub Actions CI                                                                     |
| Jobs                  | Redis 7 + BullMQ — `usage-sync` scheduler, retry/backoff, delayed retries, distributed lock, `usage-sync` queue/worker, and shared Redis rate-limit store |
| Analytics _(planned)_ | GraphQL read-only BFF (`/api/v1/graphql`, code-first + DataLoader; REST for auth/webhooks/writes)                                                         |
| Cloud _(planned)_     | AWS subset via Terraform + LocalStack: S3 backups/CSV, SSM/Secrets Manager, GitHub OIDC IAM roles, ECR                                                    |

## Layout

```
apps/web       → Angular dashboard + Telegram Mini App surface
apps/api       → NestJS 12 API (modules: auth, connections, usage, subscriptions,
                 budgets, alerts, telegram, forecast) + Drizzle schema/migrations
libs/shared    → zod DTOs, enums, money.ts (µUSD), forecast.ts  (framework-free)
infra/docker   → compose.yml (Postgres dev + Redis) · compose.prod.yml · Dockerfiles
infra/k8s      → Deployments/Services/Ingress/ConfigMap/Secrets (+ kustomize)
context/       → AI-agent authoritative docs (brief, architecture, standards, …)
```

## Quickstart (local dev)

Prereqs: Node ≥ 22.22, pnpm ≥ 9, Docker.

```bash
pnpm install
docker compose -f infra/docker/compose.yml up -d postgres redis  # Postgres :5433 · Redis :6379
cp .env.example .env                                         # set JWT_SECRET etc.
pnpm db:generate && pnpm db:migrate                          # Drizzle migration
pnpm db:seed                                                 # demo data (optional)
pnpm dev                                                     # API :3000 · web :4200
```

- API docs (Swagger): http://localhost:3000/docs
- API prefix: `/api/v1`
- The API requires Redis at startup: if Redis is unreachable, scheduler registration times out and the process exits non-zero within ~5s (fail fast). `GET /api/v1/health` reports both database and Redis readiness (503 if either is down).

## Commands

```bash
pnpm build          # turbo: shared → api → web
pnpm test           # Vitest (shared unit + api + web component)
pnpm typecheck      # tsc --noEmit (api/shared) + ng build dev (web)
pnpm lint           # oxlint across packages
pnpm format         # prettier --write .
pnpm qa             # live browser verification (scripts/qa; dev Postgres + Redis up)
```

## Per-workspace environment (local Docker)

Orca can run each workspace for this repo inside a disposable local Docker container reached over SSH. In the workspace composer choose **Run on → Local Docker (SSH)** for this repo (recipe id `local-docker` in `orca.yaml`; scripts in `scripts/orca-vm/`, image build context in `infra/docker/orca-ssh/`). The composer reads `environmentRecipes` from the primary checkout, so `orca.yaml` must exist on the primary branch/checkout.

### Prereqs (Windows 10/11)

- Docker Desktop (Linux containers) running — verify with `docker version`.
- Git Bash at `C:\Program Files\Git\bin\bash.exe` (the `.cmd` launchers call it; WSL `bash` is a fallback).
- Host Compose Postgres + Redis running for DB/Redis-dependent commands:
  `docker compose -f infra/docker/compose.yml up -d postgres redis`
  The generated dev `.env` points `DATABASE_URL`/`REDIS_URL` at `host.docker.internal` (ports 5433/6379). No host `.env`, OpenRouter, or Telegram secrets are copied into the container.

### One-time setup

1. Build the base image: `bash scripts/orca-vm/local-docker-base.sh` (writes gitignored `scripts/orca-vm/local-docker-state.json`; generates the gitignored repo-local SSH keypair under `scripts/orca-vm/`).
2. Auth checkpoint (owner, own terminal): `bash scripts/orca-vm/local-docker-auth.sh start`, then run the interactive login inside the auth container: `docker exec -it orca-local-docker-auth opencode auth login`. Verify with `bash scripts/orca-vm/local-docker-auth.sh verify` (exit code of a structured `opencode auth list --format json` check), then commit the auth image with `bash scripts/orca-vm/local-docker-auth.sh commit` (strips per-container SSH host keys/`authorized_keys`, commits `costguard-orca-local-docker-auth:latest` with `--change='ENTRYPOINT ["/usr/local/bin/orca-docker-ssh-entrypoint"]'`, removes the auth container).
3. Free gate: `orca vm recipe doctor local-docker --repo-path . --json` (must have no `fail` and no `warn`).
4. Live self-test: `orca vm recipe doctor local-docker --repo-path . --provision --json` (create → validate JSON → destroy).

### What runs inside

- `node:24-bookworm` with `git`, `openssh-server`, `bash`, `curl`, `ca-certificates`, corepack + pnpm 11.24.0, and the `opencode` CLI, running as the non-root user `orca`.
- `sshd` on port 22, published only on loopback with a random host port (`-p [IP_ADDRESS]::22`). Each container generates unique ed25519 host keys on first start; base/auth images contain no host keys. Host keys are read through trusted local `docker exec`, recorded per endpoint in the desktop's `~/.ssh/known_hosts`, and host-key checking is never disabled.
- Hardened runtime: no `--privileged`, no Docker socket, no host bind-mounts, default bridge network, `--security-opt no-new-privileges`, `--cap-drop ALL`, `--cpus 2 --memory 4g --pids-limit 512`; a sysctl lets the non-root `sshd` bind port 22.
- Git auth: repo visibility is checked with `gh repo view`; a public repo clones without a token. For a private repo the token comes from `GH_TOKEN`, `GITHUB_TOKEN`, or `gh auth token` (`passEnv` in `orca.yaml`) and is passed only to the one-off clone `docker exec` environment via a `GIT_ASKPASS` helper that is deleted afterwards — never in the container's persistent env, image, scripts, or state.
- `orca.yaml` `scripts.setup` runs `node scripts/orca-vm/workspace-setup.mjs`: creates a minimal dev `.env` from `.env.example` only when `.env` is missing (random dev `JWT_SECRET`, placeholder Telegram token, `host.docker.internal` DB/Redis) and runs `pnpm install --frozen-lockfile` when `node_modules` is absent (with `PUPPETEER_SKIP_DOWNLOAD=1`).
- Lifecycle: `suspend` stops the container; `resume` starts it and emits fresh SSH connection JSON (Docker Desktop may assign a new random host port, so the `known_hosts` entry is refreshed); `destroy` verifies/removes the matching endpoint entry and runs `docker rm -f`.

### Security boundary & limitations

- The container is the security boundary. OpenCode inside a workspace may run in auto-approve mode; the repository's `opencode.json` deny rules remain in effect and are not weakened by this recipe. Never add host bind-mounts, Docker-socket mounts, or real secrets to the recipe.
- Full `pnpm qa` inside the container is deferred: the QA harness shells out to host `docker compose` (`psql`, `redis-cli`) and launches Puppeteer/Chromium. `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` work inside the container; QA still runs on the desktop.
- DB/Redis are shared from host Compose (the owner must keep those services running; container DB data is not isolated).
- OpenCode auth state in the committed auth image is reusable login state; re-run the auth checkpoint if the provider credential expires.
- Destroy removes the workspace container only; base/auth images and the repo-local SSH key remain for reuse.

## Product notes

- Personal/self-hosted tool — **no billing, no plans** (see `PRODUCT.md`).
- OpenRouter sync uses snapshot-deltas of `GET /api/v1/key` (idempotent via `dedupe_hash`). Scheduled sync runs hourly via a BullMQ 6 Job Scheduler (`USAGE_SYNC_CRON`, default `0 * * * *`) → `usage-sync` queue → per-connection worker reusing the same idempotent service; **manual "Sync now" stays synchronous**. `REDIS_URL` (`redis://` or `rediss://`) is **required** in every environment.
- Why Redis + BullMQ: in-process cron dies with the process, cannot retry with backoff/delayed jobs, and cannot coordinate replicas; Redis + BullMQ covers scheduling, retries/delayed jobs and a distributed lock, and doubles as the shared rate-limit store (and `/health` dependency) with no extra Postgres schema. RabbitMQ and Kafka are rejected for this single-user tool (no event-stream/replay need) — reconsider only if scale/replay need is proven.
- Provider API keys are stored AES-256-GCM encrypted server-side. `ENCRYPTION_KEY` (64 hex) is required in production (dev/test falls back to deriving from `JWT_SECRET`); rotating it later needs a key-version/dual-read migration — see `.env.example` + `context/architecture.md`.
- Delivery tiers: dev compose → prod-like compose (real images + Caddy) → single-VPS compose or optional k3s/k3d; planned AWS option (EC2/ECS compose or k3s, S3 backups, SSM secrets, OIDC deploy, Terraform) — EKS optional only.
- Planned extensions (not yet implemented — see `context/build-plan.md`): budget-check/alert-delivery BullMQ queues + Telegram retry (item 12), **14a** GraphQL read-BFF, **18–19** AWS delivery/IaC. Each new tech = its own commit with problem + why-not-simpler.

## Docs

`context/…` holds the authoritative engineering + product docs (project brief, architecture, data model, UI tokens, build plan, progress tracker). `AGENTS.md` / `.clinerules` describe the AI-assisted delivery workflow used on this repo.

License: MIT.
