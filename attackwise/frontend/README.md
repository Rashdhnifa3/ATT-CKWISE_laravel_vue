# ATT&CKWISE frontend (Nuxt)

Threat-defense planner: pick MITRE ATT&CK Enterprise techniques, choose ATT&CK mitigations and
MITRE D3FEND defenses, score them, and export an executive report (Word, print/PDF, JSON).

It is a client-side Nuxt 4 app (`ssr: false`). All data comes from the Laravel API in `../backend`:

| Data | Endpoint |
|---|---|
| ATT&CK collection index | `GET /api/v1/attack/index` |
| ATT&CK Enterprise bundle (newest release) | `GET /api/v1/attack/bundles/enterprise-attack/{version}` |
| ATT&CK ↔ D3FEND mapping | `GET /api/v1/d3fend/mapping` (falls back to `public/d3fend/attack-d3fend.json`) |

Plans are saved in the browser (`localStorage`, key `attackwise-plans`) and as files in the ATT&CK
Navigator layer format with an `attackwise` extension. Plans from the previous Angular version open as-is.

## Run

```sh
npm install
npm run build          # static site in .output/public, served by Laravel at http://127.0.0.1:8000/
```

Development with live reload (needs `php artisan serve` running in `../backend`):

```sh
npm run dev            # http://127.0.0.1:3000/, /api is proxied to 127.0.0.1:8000
```

## Check

```sh
npm run typecheck
npm run build && npm run test:e2e   # Playwright, API mocked from e2e/fixtures.ts
```

## Layout

- `app/app.vue`: page shell (header, home or plan, footer).
- `app/components/`: `AppHeader`, `HomeView`, `WorkspaceTools`, `PlanningView` and its steps
  (`AttackStep`, `DefenseStep`, `ReportStep`, `ScoreDrawer`), `AwIcon`.
- `app/composables/`: `useUi` (language, theme), `useAttack` and `useD3fend` (API data),
  `useWorkspace` (open/saved plans, import/export), `usePlanner` (planning logic and risk).
- `app/utils/`: STIX parsing, plan file format, storage, risk formula, Word report, Arabic labels.
- `app/assets/css/`: styles carried over from the Angular version (`tokens`, `shell`, `planning`).

When updating D3FEND, refresh the offline copy from the backend after `php artisan d3fend:sync`:
`cp ../backend/storage/app/attack/d3fend/attack-d3fend.json public/d3fend/`.
