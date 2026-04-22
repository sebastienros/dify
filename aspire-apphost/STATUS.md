# Dify Aspire AppHost status

## Resources modeled in `apphost.ts`

The AppHost creates these Aspire resources:

1. `db-postgres` - PostgreSQL for Dify metadata.
2. `redis` - Redis for caching and Celery broker state.
3. `ssrf-proxy` - Squid sidecar used by the sandbox service.
4. `sandbox` - `langgenius/dify-sandbox:0.2.14`.
5. `weaviate` - vector store for Dify knowledge features.
6. `dify-api` - local-source Dockerfile build from `api/Dockerfile`.
7. `plugin-daemon` - plugin service container.
8. `dify-worker` - local-source Dockerfile build from `api/Dockerfile` with `MODE=worker`.
9. `dify-web` - host executable running `pnpm -C web run dev` from the local repository source.

## What was achieved

1. The AppHost is checked into the target repository as TypeScript under `aspire-apphost/`.
2. Dify secrets and sensitive settings were moved into Aspire-generated parameters:
   - database password
   - Redis password
   - Dify secret key
   - sandbox API key
   - plugin daemon key
   - plugin inner API key
   - Weaviate API key
3. The web tier runs from local source under Aspire. On the validation machine, `http://localhost:3100/` came up successfully and redirected to `/apps`.
4. Endpoint wiring is partially dynamic:
   - the web tier derives its API prefixes and socket URL from the Aspire-managed API endpoint
   - the API and worker derive their web URLs from the Aspire-managed web endpoint
5. The same `api/Dockerfile` used by `dify-api` builds successfully with plain `docker build` outside Aspire.

## Remaining limitations

1. `dify-api` created via `addDockerfile(...)` stays in `Waiting` under Aspire even after `db-postgres`, `redis`, `sandbox`, and `weaviate` are healthy. Because `plugin-daemon` and `dify-worker` depend on `dify-api`, they remain blocked behind it.
2. The `dify-api` behavior above appears to be an Aspire-side limitation or missing diagnostic in the local-source Dockerfile resource path, not a Dify Dockerfile failure, because `docker build` of `api/Dockerfile` succeeds outside Aspire.
3. Building the production web image from `web/Dockerfile` failed on the validation machine with Docker memory exhaustion during `pnpm build && pnpm build:vinext`. For that reason, this AppHost runs the web tier from local source as a host executable instead of a local-source Docker image.
4. OTEL/dashboard integration was prepared in the AppHost, but it was not validated end to end because the backend never reached `Running`. Independent code inspection also suggests a likely interoperability issue: Dify OTLP auth appears bearer-only, while Aspire dashboard OTLP uses `x-otlp-api-key` when auth is enabled.

## How to try it

```bash
cd aspire-apphost
npm install
aspire restore
aspire run
```
