

- `GET /api/v1/health` → `{data: {status: "ok"}}`.
- `GET /api/v1/attack/index` → `{data: <original collection index>}`.
- `GET /api/v1/attack/bundles/{domain}/{version}` → `{data: <original STIX bundle>}`.

Responses preserve all STIX fields. Domain/version validation and index membership constrain upstream fetches; no arbitrary URL proxy or layer upload endpoint. Failures use JSON `{error: {code, message}}` with suitable HTTP status. Official data are cached on disk. CORS allows configured frontend origins. Default browser configuration is served by Vite/static hosting. Configured custom sources and TAXII stay browser-side, respecting browser CORS.

## Implementation notes (v1)

- Frontend base path: `/api/v1` (the Nuxt app's `runtimeConfig.public.apiBase` in `attackwise/frontend/nuxt.config.ts`). The index is requested from `/api/v1/attack/index`, and each bundle from `/api/v1/attack/bundles/{domain}/{version}`.
- The index response is wrapped as `{"data": ...}`; the frontend unwraps it.
- Error codes: `domain_not_found`, `version_not_found` and `technique_not_found` (404), `not_found` (404, unknown route), `method_not_allowed` (405), `rate_limited` (429), `upstream_unavailable` (502), `d3fend_not_synced` (503), `http_error` (other).
- Bundles are cached per version on the `attack` disk and never re-downloaded; the index refreshes after `ATTACK_INDEX_TTL` seconds.
- Postman collection: `attackwise/postman/ATTACKWISE.postman_collection.json` (run with Newman).

## D3FEND endpoints

Source: the official MITRE D3FEND API at `https://d3fend.mitre.org` (alpha, served as static JSON). Endpoints used upstream: `/api/version.json`, `/api/offensive-technique/all.json`, `/api/offensive-technique/attack/{ID}.json`, `/ontologies/d3fend.json`.

- `GET /api/v1/d3fend/version` → `{data: {upstream: <D3FEND version.json>, synced: {d3fend_version, generated_at, attack_ids_covered, unique_relationships} | null}}`.
- `GET /api/v1/d3fend/mapping` → the full ATT&CK ↔ D3FEND mapping in the `attackwise-d3fend-v1` format the frontend loads (not wrapped in `data`). `503 d3fend_not_synced` until the first sync.
- `GET /api/v1/d3fend/attack/{attackId}` (`T1234` or `T1234.001`) → live defenses for one technique: `{data: {attack_id, name, tactics, relations: [{defense: {id, ontology_id, d3fend_id, name, tactic, query}, type, evidence: [{defense_relation, offensive_relation, artifact, attack_tactics}]}]}}`. Cached for `D3FEND_TECHNIQUE_TTL` seconds; stale copy served if upstream is down.

The mapping is built by `php artisan d3fend:sync` (scheduled daily at 03:00; skipped when the D3FEND version is unchanged; `--force` rebuilds). A failed sync keeps the previous mapping. Conversion rules match the earlier spreadsheet import (same validation, de-duplication and output shape); `query` is the defense's parent technique in the D3FEND ontology (`def_tech_parent_label`). The frontend falls back to its bundled copy `attackwise/frontend/public/d3fend/attack-d3fend.json` when the API is unreachable.

## Running frontend and API together

Laravel serves the static build of the Nuxt frontend (`attackwise/frontend`) from `FRONTEND_DIST_PATH` (default `../frontend/.output/public`) on the same origin as `/api`, so the frontend's relative `/api/v1/...` URLs need no proxy or CORS.

1. `cd attackwise/frontend && npm install && npm run build`
2. `cd attackwise/backend && php artisan d3fend:sync` (first time; then daily via the scheduler)
3. `php artisan serve` and open `http://127.0.0.1:8000/`

Every path except `/api/*` and `/up` returns the frontend (unknown extensionless paths return `index.html`; missing files are 404; dotfiles and paths outside the build are never served). Files under `_nuxt/` are cached as immutable; everything else is revalidated. If the build is missing, `/` returns 503 with build instructions. For development with live reload, `npm run dev` in `attackwise/frontend` serves the app on port 3000 and proxies `/api` to `127.0.0.1:8000`. The Word report records the D3FEND source and version, e.g. `MITRE D3FEND 1.6.0 (live API)`.
