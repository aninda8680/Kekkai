# CLOAK-ENV public beta deployment preparation

Date: 2026-11-27. Primary context: [DAY1_FINAL_REPORT.md](DAY1_FINAL_REPORT.md), [DAY2_SECURITY_VERIFICATION.md](DAY2_SECURITY_VERIFICATION.md), [DAY2_INFRASTRUCTURE_REPORT.md](DAY2_INFRASTRUCTURE_REPORT.md), and [DAY2_PERFORMANCE_REPORT.md](DAY2_PERFORMANCE_REPORT.md). Repository `HEAD` remains `78df9af23bd0bfeff2aa80d2fc0dadf56f1bb274` with an uncommitted working tree. This report covers deployment changes and verification performed here. No production system, database, registry, or live deployment was accessed.

## Verdict

**NO-GO for public beta.** The previously exposed sibling-admin database credential still requires owner rotation and exposure review (HYGIENE-001, Critical). AUTH-002, CRYPTO-002, and API-001 remain High/PARTIAL without real PostgreSQL/Redis concurrency and outage results. Docker is unavailable locally, so neither container image nor a complete staging stack was built or started. The dashboard production build failed because `next/font/google` could not fetch fonts in this environment. The prior infrastructure report recorded 13 runtime dependency advisories, including 1 Critical and 9 High; the current online audit could not reach its advisory source. The new CI gate is designed to block release on these failures but has not run on GitHub.

No existing audit finding was marked FIXED in this pass. Source configuration and local static/synthetic checks improve deployment safety but do not prove operational controls.

## Deployment architecture and environment separation

| Environment | Components | Exposure and purpose |
|---|---|---|
| Development | `docker-compose.yml`: PostgreSQL 15 and Redis 7 only; API and web run via npm | DB/Redis host ports now bind to `127.0.0.1` only; DB credentials must be supplied in an ignored repository-root `.env`. `npm run dev:all` checks that `DATABASE_URL` exactly matches those loopback DB values before any migration. This Compose file is **not** a production deployment. |
| Staging | `compose.deploy.yml`: digest-pinned API and web images; separate private PostgreSQL and Redis | Same `NODE_ENV=production` code path as production, unique `DEPLOY_PROJECT=cloak-env-staging`, unique loopback ports, synthetic users and distinct keys. A trusted HTTPS proxy exposes the two public origins. External DB requires verified TLS; Redis requires TLS and authentication. |
| Production | Same `compose.deploy.yml` with different image digests, ports, credentials, database, Redis, and domains | Only the trusted HTTPS proxy is public. API/web containers bind to host loopback, run as non-root, drop capabilities, use read-only filesystems and bounded writable tmpfs. PostgreSQL and Redis must be private and reachable only from authorized application/release runners. |

The sibling `../kekkai-admin` app is **not** included in either deployment Compose file. Its source was hardened in the previous security pass, but its deployment status is unknown. The owner must confirm it is absent from the beta network or independently govern it behind trusted HTTPS and restricted access. A source-level Basic credential does not replace deployment inventory or the required database credential rotation.

Minimum cost-conscious beta topology: one web instance, two API instances if availability across a single API failure is required, one backed-up PostgreSQL primary, and one private Redis service. A single API instance is cheaper but makes maintenance and instance failure visible to users. `DB_POOL_MAX=10` on two APIs caps the intended API pool at 20 connections before migration/admin connections. No Kubernetes or additional microservice is required. Managed or self-hosted PostgreSQL/Redis are acceptable if backups, private access, TLS, monitoring, and recovery are demonstrably in place; no provider or paid service is mandated.

## Infrastructure and configuration requirements

| Area | Required control | Local verification status |
|---|---|---|
| Container build | API and web Dockerfiles use a specific Node 22/Alpine tag, lockfile-driven `npm ci`, separate build/runtime stages, and non-root runtime. API runner copies the Prisma Client generated in the builder instead of invoking an absent Prisma CLI after `--omit=dev`. Docker build and runtime have **not** been tested. The exact base tag is listed in [Docker's official Node image catalog](https://hub.docker.com/_/node/tags?name=22); deployment images themselves must be selected by immutable digest. |
| Image contents | `.dockerignore` excludes env files, audit reports, Git metadata, tests, caches, and scratch artifacts. Runtime stages copy only compiled API/shared files or Next standalone/static/public output. No secret value is supplied as a Docker build argument. Image-layer inspection remains unverified without Docker. |
| Runtime privilege | `USER node` in both Dockerfiles; deploy Compose uses `read_only`, `cap_drop: ALL`, `no-new-privileges`, PID and memory limits, and writable tmpfs. Web cache has a bounded tmpfs owned by uid 1000. Container startup under these restrictions remains unverified. |
| Database | Production remote URL must have `sslmode=verify-full`, credentials, a database name, and no URL `ssl`/`host` override; API boot rejects weaker modes. This closes a `pg-connection-string` override path in which URL parameters could replace the Pool's `ssl` option. Runtime role should have only application permissions; migration role is separate. Real certificate and role checks remain unverified. |
| Redis | Production remote URL must use `rediss://`; deploy preflight also requires authentication and expected host match. `/readyz` checks Redis and DB. Real two-instance counting and outage behavior remain API-001. |
| Web origin | `API_URL` must be a bare HTTPS origin. `apps/kekkai-web/instrumentation.ts` invokes the existing origin validator at production server initialization, per the [Next.js instrumentation convention](https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation). Integration of this startup hook in a complete web build remains unverified because font fetching failed. |
| Reverse proxy | Exactly one trusted proxy hop matches the API's current `trust proxy: 1`. Only ports 443 (and redirect-only 80) should be public; Compose binds application ports to loopback for a proxy on the same host. If the proxy/load balancer is on another host, use private binding and firewall rules instead of changing to public `0.0.0.0`. Strip untrusted forwarded headers at the proxy. |
| Headers/cookies | API Helmet/HSTS/CSP and explicit CORS allow-list remain; web CSP/HSTS remain configured. API refresh cookie is `httpOnly`, `secure` in production, `SameSite=Strict`, and scoped to refresh path. Browser/proxy behavior, CSP compatibility, and cross-origin refresh flow need staging checks. |

The Node tag and npm lockfile constrain builds, but an image tag can still be republished. CI should record the resolved base digest and sign/retain the produced API/web image digests; deployment preflight accepts only `@sha256:` image references. Dockerfile build reproducibility and native module compatibility with Node 22 are pending a Docker-capable runner. Pinning the CI Actions to specific release tags removes the former floating Trivy `@master`; verified immutable commit SHA pinning remains a later supply-chain improvement. The [Gitleaks v3 release](https://github.com/gitleaks/gitleaks-action/releases) uses Node 24, replacing the retired v2 runtime, and the [Trivy action release](https://github.com/aquasecurity/trivy-action/releases) supplies the version used in CI.

## Environment variable inventory

All actual values belong in a deployment secret provider or a protected file **outside** the repository. The example files contain empty or intentionally invalid placeholders. Never run `docker compose config` without `--quiet` in CI or a shared terminal because it can render resolved environment values.

| Variable | API | Web | Deployment/preflight use |
|---|---|---|---|
| `NODE_ENV` | Required `production` | Required `production` | Both paths exercise production validation. |
| `DATABASE_URL` | Required secret | — | PostgreSQL URL with `sslmode=verify-full`; staging and production values must differ. |
| `REDIS_URL` | Required secret | — | Private `rediss://` endpoint with auth; staging and production values must differ. |
| `JWT_SECRET` | Required secret, at least 32 characters | — | Unique per environment; separate from KEK and audit key. |
| `MASTER_KEK` or `MASTER_KEKS` plus `ACTIVE_KEK_VERSION` | Required secret | — | 64-hex key or versioned key ring; retain historical keys until decrypt/rewrap verification. |
| `AUDIT_HMAC_KEY`, `AUDIT_HMAC_KEY_VERSION` | Required secret/version | — | Distinct from JWT and KEK; keep historical verification material. |
| `ALLOWED_ORIGINS`, `FRONTEND_URL` | Required HTTPS origins | — | Match the dashboard's public origin; never wildcard. |
| `API_URL` | — | Required HTTPS origin | Server-side API target; no credential or path in URL. |
| `PORT`, `DB_POOL_MAX` | 4000 / bounded 1–50 | — | Port and pool cap; Compose defaults to 4000 and 10. |
| `DEPLOY_ENV`, `DEPLOY_PROJECT` | — | — | Distinct `staging`/`production` project names; validated before Compose. |
| `API_IMAGE`, `WEB_IMAGE` | — | — | Immutable registry image digests, never mutable tags. |
| `API_LOOPBACK_PORT`, `WEB_LOOPBACK_PORT` | — | — | Distinct unprivileged host ports for the local reverse proxy. |
| `EXPECTED_DB_HOST`, `EXPECTED_REDIS_HOST` | — | — | Preflight cross-checks the URL host against the intended environment to reduce accidental cross-environment connections. |
| `DEV_DB_USER`, `DEV_DB_PASSWORD`, `DEV_DB_NAME` | Local development only | — | Required by `docker-compose.yml`; never reuse staging/production values. |

`apps/api/.env.example`, `apps/kekkai-web/.env.example`, `.env.development.example`, and `.env.deploy.example` are templates only. The deployment preflight validates image digests, host matches, TLS, origins, key lengths/separation, ports, and environment naming without printing values. It must run with the same protected env file used by Compose.

## Modified files

| File | Purpose |
|---|---|
| `apps/api/Dockerfile`, `apps/kekkai-web/Dockerfile` | Specific Node base tag; complete workspace manifests for lockfile install; API generated Prisma Client copied into runtime; runtime non-root and readiness health check. |
| `docker-compose.yml`, `.env.development.example`, `package.json`, `scripts/check-local-db.mjs` | Development-only DB/Redis on loopback; no fixed database password; `dev:all` refuses migrations targeting any remote or mismatched database. |
| `compose.deploy.yml`, `.env.deploy.example` | Shared staging/production API/web deployment with digest images, runtime-only secrets, private/loopback exposure, and restricted containers. |
| `.dockerignore`, `.gitignore` | Exclude audit reports and build/test artifacts from image context; allow safe tracked templates while ignoring local env files. |
| `scripts/validate-deploy-config.mjs`, `scripts/validate-deploy-config.test.mjs` | Fail-closed deployment preflight and synthetic negative tests. |
| `apps/api/src/server.ts`, `apps/api/.env.example` | Tightened production DB/Redis/TLS/frontend/key validation; invalid templates. |
| `apps/kekkai-web/instrumentation.ts`, `apps/kekkai-web/.env.example` | Production API origin startup check and safe template. |
| `.github/workflows/ci.yml` | Modernized action versions, corrected npm audit exit-code gate, added build/type/preflight checks, Redis test service, API/web container scans, and aggregate release gate. |
| `docs/audit/DAY2_DEPLOYMENT_REPORT.md` | This evidence and runbook. |

## Staging and local verification results

| Check | Result | Boundary |
|---|---|---|
| `docker-compose -f docker-compose.yml config --quiet` with synthetic development values | **Passed**; missing DB password rejected | Syntax/interpolation only; no service started. |
| `docker-compose -f compose.deploy.yml config --quiet` with synthetic staging values | **Passed** | Syntax/interpolation only; no image pulled. |
| Deployment preflight Node tests | **4/4 passed** | Accepts synthetic staging config; rejects weak DB TLS/host mismatch, plaintext Redis/mutable image, and missing/reused key material. |
| Development migration guard | **Passed** with a synthetic matching loopback URL; **rejected** a synthetic remote URL | No migration was run. |
| Focused API Vitest (11 files) | **29/29 passed** | Mocks/synthetic credentials; no PostgreSQL or Redis integration. A mock audit-write warning did not fail the suite. |
| API, shared and CLI TypeScript builds; web TypeScript `--noEmit` | **Passed** | Local Node 24, not the untested Node 22 container runtime. |
| Production API boot with synthetic unsafe remote DB TLS mode | **Rejected with exit 1** | Confirms startup validation; no database or Redis connection was established. |
| Main web `next build` with synthetic `API_URL` | **Failed**: Google Fonts Geist/Geist Mono could not be fetched | No successful production web bundle or integrated startup-hook check. |
| Docker image build, Prisma migration, full stack start, API/web communication, account/CLI/project/environment/secret/team/session/audit workflows, restart/outage/graceful shutdown | **Not run** | Docker daemon unavailable (`npipe:////./pipe/docker_engine` missing; `com.docker.service` stopped); no local PostgreSQL/Redis ports listening. No production endpoint was used. |

Staging acceptance must use disposable PostgreSQL and Redis, apply the actual migrations, then exercise registration, web login, CLI device login and refresh, project/environment creation, secret push/pull/run injection, team roles and tenant denial, membership/session revocation, audit-chain verification, `/readyz` under dependency outages, restarts, SIGTERM drain, and frontend-to-API traffic through the HTTPS proxy. Those are **test instructions, not completed results**. Redis two-instance limits and PostgreSQL concurrency/DEK tests from the security report remain mandatory.

## CI/CD verification and release safety

The workflow YAML parsed locally and contains `gitleaks`, `audit`, `typecheck`, `test`, `migrate-check`, `trivy`, and `release-gate`. The old `npm audit | tee` masked the audit exit code; it now runs directly and fails on high/critical findings or registry errors. The gate checks every job result, including skipped jobs. API/shared/CLI builds, web type/build, Prisma generation/migrations, focused deployment preflight tests, full API tests with a disposable PostgreSQL service, and API/web Trivy scans are configured. The action versions were updated to [Checkout v6](https://github.com/actions/checkout/releases), [setup-node v6](https://github.com/actions/setup-node/releases), Gitleaks v3, and Trivy v0.36.0.

**Not verified:** no GitHub Actions run was available in this session. `npm audit --omit=dev --audit-level=high --json` returned an error without advisory metadata locally, so the prior report's 13 advisories must be treated as unresolved until a fresh CI audit proves otherwise. Docker/Trivy checks have not run locally. Existing full database-backed tests may still fail; the gate should block deployment rather than bypass them. CI does not publish or deploy. Registry push, image signing, production migration, and rollout require owner-controlled release steps after a green gate.

## Deployment instructions and ordering

1. **Before any staging deployment:** rotate/revoke the exposed sibling-admin DB credential and inventory live admin surfaces. Resolve current critical/high dependency advisories. Obtain a Docker-capable CI runner and isolated TLS-enabled staging PostgreSQL/Redis with synthetic credentials. Keep staging and production secret stores and database users separate.
2. **Build and gate:** from a reviewed commit, run the CI release gate. Build API/web images from the Dockerfiles with the committed lockfile; scan both images; record immutable registry digests. Do not pass secrets through `docker build --build-arg`, `ARG`, or committed files. The current web font fetch must be made reliable in CI before accepting a build.
3. **Validate configuration:** place a protected `staging.env` or `production.env` outside this repository. Run `node --env-file=/secure/staging.env scripts/validate-deploy-config.mjs`, then `docker compose --env-file /secure/staging.env -f compose.deploy.yml config --quiet`. Repeat with the production file only during an approved production release. The files must contain different image/project/host/secret values.
4. **Back up and migrate:** take a verified PostgreSQL backup/snapshot and retain the old KEK/audit-key versions. From a release runner with private DB access and the exact reviewed commit, run `npm ci --no-audit --no-fund`, `npx prisma generate --schema=prisma/schema.prisma`, then `npm run db:migrate:deploy` with the target `DATABASE_URL` injected as an environment variable. Use a dedicated migration DB role; never use `db push --accept-data-loss` for release. Run migrations before rolling API instances. No migration was run here.
5. **Deploy images:** owner pulls the approved digest images and runs `docker compose --env-file /secure/staging.env -f compose.deploy.yml up -d --no-build`. Configure the trusted HTTPS proxy to route the dashboard and API domains to their distinct loopback ports; expose neither application origin port directly. Apply private network ACLs so only API/release runners reach DB/Redis. Run staged smoke and `/healthz`/`/readyz` checks before traffic cutover. The same sequence applies to production only after explicit release approval.
6. **Operational gates:** verify browser refresh cookies and CORS from the real domains, JWT/device refresh, service tokens, audit-chain continuity, Redis fail-closed behavior, and two-instance limits. Record evidence and owners for every previously partial Critical/High finding. An unsuccessful gate leaves the previous deployment serving traffic.

For DNS, assign separate `app` and `api` hostnames (and an isolated `admin` hostname only if approved), point them to the trusted proxy, provision certificates for every hostname, enforce HTTPS and HSTS after validation, and verify certificate renewal. The current `trust proxy: 1` assumes exactly one trusted hop; change it only with a documented proxy topology and tests. For a proxy on another host, the loopback binding in Compose is intentionally unreachable and must be replaced with private-address binding plus firewall rules before deployment.

## Rollback, backup, monitoring and incident response

- **Application rollback:** retain prior API/web image digests and the previous protected env version. Repoint Compose to the prior digests, run the configuration preflight, redeploy, and verify `/readyz`, login, sync, and audit writes. Do not roll back to an image that lacks support for newly applied schema fields or current key versions.
- **Schema rollback:** migrations are additive in the current working tree, but actual PostgreSQL execution is unverified. Prefer forward fixes. Restore a database snapshot only after validating data loss, KEK/audit-key compatibility, and a tested restore in isolation. Do not assume application rollback reverses a database migration.
- **Key recovery:** store KEK ring and audit HMAC versions separately from image/DB backups. Keep old keys until every project DEK unwrap, ciphertext check, and historical audit verification passes. Never restore a DB snapshot after discarding the keys needed to read it.
- **Backups:** schedule daily encrypted PostgreSQL backups and a tested restore drill; define retention and recovery objectives. Protect Redis access, but rate-limit counters can be rebuilt after loss if the API remains fail-closed during the outage. Monitor backup success, DB connection saturation, Redis availability, `/readyz`, 5xx/429 rates, auth anomalies, audit-write failures, and container restarts. Avoid secret-bearing log fields.
- **Incident response:** owner must maintain a contact/rotation runbook for leaked DB/JWT/KEK/audit keys. On suspected compromise, restrict public access, preserve logs and snapshots, revoke sessions/tokens, rotate credentials in the correct order, validate audit integrity, and redeploy reviewed image digests. No credential rotation or live action was performed here.

## Remaining blockers and manual owner actions

1. **Critical:** rotate/revoke the historically embedded sibling-admin database credential; confirm exposure, access logs, DNS and deployment inventory. Do not expose the sibling app until trusted TLS/proxy and network restrictions are verified.
2. **High:** run real PostgreSQL tests for refresh/device transaction isolation and first-write DEK/ciphertext compatibility; run real two-instance Redis limit and disconnect tests. Docker service was unavailable locally.
3. Resolve the dependency advisories recorded in `DAY2_INFRASTRUCTURE_REPORT.md` and obtain a fresh successful online `npm audit` plus image scans. The new CI gate currently should fail rather than permit release.
4. Produce successful API and web container builds, inspect final image contents, test non-root/read-only runtime, and complete the full staging workflow through HTTPS. Main web build currently cannot fetch fonts in this environment.
5. Owner must provide distinct staging/production domains, TLS proxy, private DB/Redis endpoints, secret store, backup/restore evidence, monitoring destination, image registry/digests, and an approved deployment window. No account, infrastructure purchase, registry push, or live change was made.

The deployment configuration is prepared for review; **public beta remains NO-GO** until the Critical/High findings and operational gates above are verified closed.
