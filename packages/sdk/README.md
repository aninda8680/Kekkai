# CLOAK-ENV Runtime SDK

Use `@cloak-env/sdk` on Node.js 18+ to load secrets from a CLOAK-ENV environment into your server process.

- **Web Dashboard:** [https://cloak-env.vercel.app](https://cloak-env.vercel.app)

```sh
npm install @cloak-env/sdk
```

Create a read-only service token scoped to the deployment environment. In Vercel, add only `CLOAK_ENV_TOKEN` for runtime access to your vault and set it for the appropriate deployment targets. For a self-hosted API, also set `CLOAK_ENV_HOST`.

## Next.js on Vercel

Add `instrumentation.ts` at your project root or in `src/` alongside `app/`:

```ts
import { registerCloakEnv } from '@cloak-env/sdk/next';

export async function register() {
  await registerCloakEnv();
}
```

The helper loads secrets in the Node.js runtime and skips Edge. It also skips when the token is absent, including during builds that lack the token. Pass `{ required: true }` if Node.js startup should fail when the token is missing.

For `NEXT_PUBLIC_*` variables that Next.js must embed during compilation, make the token available to the build and set the build command to:

```sh
npx cloak-env run -- next build
```

Any variable prefixed with `NEXT_PUBLIC_` is public client-side data.

## Node.js

```js
import { loadCloakEnv } from '@cloak-env/sdk';

await loadCloakEnv();
await import('./server.js');
```

`loadCloakEnv()` returns the names it assigned and preserves existing environment variables by default. Pass `{ override: true }` to replace them. Use `fetchCloakEnv()` to read a copy of the secrets without writing to `process.env`.

Each process caches successful pulls for five minutes by default and shares concurrent refreshes for the same host, token, and environment. Set `ttlMs` to change freshness, `timeoutMs` to change the five-second timeout, or `staleIfError: false` to require a fresh result after expiry. By default, a network failure or HTTP 5xx can reuse the last successful pull even after expiry. Authentication and scope failures invalidate that entry. `clearCloakEnvCache()` clears the cache for the current process. Each call to `loadCloakEnv()` applies the result to the process environment.
