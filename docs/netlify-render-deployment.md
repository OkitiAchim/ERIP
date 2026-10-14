# ERIP free preview deployment

This deploys the Vite frontend to a new Netlify site and the API plus PostGIS database to Render's **Free** plans. It does not touch the existing `geo-risk-dashboard` site, which is connected to a different repository. The processed Akure South runtime package is uploaded once into a PostgreSQL `bytea` table; the API reconstructs its temporary raster files from that table whenever Render starts or wakes the service. Raw downloads and rasters remain out of Git.

## What the free setup means

This is a public preview suitable for demonstration, not a production service:

- Render Free web services spin down after 15 minutes without inbound traffic. The first request after sleep can wait about a minute while the API starts.
- The free API has no persistent disk. ERIP therefore keeps its 18 generated runtime assets in Postgres and reloads them into `/tmp` at startup.
- Render Free Postgres has a 1 GB storage limit, no backups, and expires 30 days after creation. There is a 14-day grace period to upgrade before Render deletes the database and its data. Export a database backup before expiry if the preview needs to continue.
- Render may restart free services and databases during maintenance. Requests can be temporarily unavailable.
- Free instances use the workspace's included service hours, bandwidth, and build minutes. If the workspace has a payment method, usage beyond included limits can incur charges. This configuration selects only `free` compute plans and creates no paid disk.

Render documents these limits in [Deploy for Free](https://render.com/docs/free). Do not describe this free preview as production-ready until a durable database and backup plan are in place.

## Files in this repository

- `netlify.toml` sets the Vite build command, `dist` publish directory, Node 22.20, SPA fallback, and static asset caching.
- `Dockerfile` builds the API with Node 22, Python, and Rasterio; `.dockerignore` excludes local secrets and data.
- `render.yaml` defines one Free API service and one Free Postgres 18 database in Frankfurt. The schema enables PostGIS.
- `backend/start.mjs` applies schema migrations, restores the checked asset set from Postgres, synchronizes the catalog, and starts the HTTP service.
- `backend/migrations/002_runtime_assets.sql` creates the table used for the 18 generated runtime files. The upload endpoint accepts only those paths and verifies each upload's size and SHA-256.

## Deploy the frontend first

1. In Netlify, create a **new** site from the private `OkitiAchim/ERIP` GitHub repository. Do not reuse `geo-risk-dashboard` (`OkitiAchim/GERD`).
2. Use the repository's `netlify.toml` settings: `npm ci && npm run build`, publish `dist`.
3. Set `VITE_MAPTILER_API_KEY` to the existing browser key and restrict that key to the new Netlify domain in MapTiler.
4. Complete the initial deploy and note the exact HTTPS origin, for example `https://<new-site>.netlify.app`.

The API URL can be added after Render assigns its public service URL.

## Deploy the free Render Blueprint

1. In Render, create a Blueprint from the private `OkitiAchim/ERIP` repository and use its `render.yaml`.
2. Select the workspace's Free plans and Frankfurt. The Blueprint defines `plan: free` for both services, with no persistent disk.
3. When prompted for `CORS_ORIGINS`, enter the exact Netlify origin, with no path or trailing slash.
4. Wait for the API deploy and copy its `onrender.com` origin. Render creates a free Postgres database with 1 GB capacity and no managed backups; it expires 30 days after creation.

The database credential is managed by Render and is not a PostgreSQL superuser. Startup uses it to run migrations, enable PostGIS, restore any stored assets, and synchronize metadata, then passes the same database URL to the API. For this free preview the API and migrations share that database-owner credential; use a separately restricted API role on a production host that supports it.

## Upload the processed runtime package

The upload contains only 18 files from `C:\Users\HP\ERIP\data`: the Akure South boundary, catalog and report, eight analysis rasters, and seven preview images (about 0.8 MB total). The server stores them in the free Postgres database with their paths, sizes, and SHA-256 values. It reloads them to ephemeral `/tmp` after a restart or spin-up.

In PowerShell at the repository root, set the API URL and local data directory, then enter the generated bootstrap token from the Render service environment when prompted:

```powershell
$env:ERIP_BACKEND_URL = 'https://<render-service>.onrender.com'
$env:ERIP_LOCAL_DATA_DIR = 'C:\Users\HP\ERIP\data'
$tokenSecure = Read-Host 'Render bootstrap token' -AsSecureString
$env:ERIP_BOOTSTRAP_TOKEN = [System.Net.NetworkCredential]::new('', $tokenSecure).Password
node backend\scripts\upload-render-runtime-assets.mjs
Remove-Item Env:ERIP_BACKEND_URL, Env:ERIP_LOCAL_DATA_DIR, Env:ERIP_BOOTSTRAP_TOKEN
```

The script uploads sequentially over HTTPS, asks the API to reload, and waits for `/api/health` to report `ready`. After that succeeds, remove `ERIP_BOOTSTRAP_TOKEN` from the Render service environment and allow the free service to redeploy. The assets remain in Postgres; the bootstrap route will no longer be available.

## Connect Netlify to the API

Set these production variables for the new Netlify site and trigger a new production deploy:

| Variable | Value |
| --- | --- |
| `VITE_ERIP_API_URL` | The Render API origin, such as `https://erip-api.onrender.com` |
| `VITE_MAPTILER_API_KEY` | The browser key, restricted to the Netlify production domain |

## Verify

1. Confirm the API's `https://<render-service>.onrender.com/api/health` returns HTTP 200 and `status: "ready"` after the asset upload.
2. Open the new Netlify site and load `/map` directly.
3. Confirm the basemap, boundary, data catalog, previews, and point profile are available after the API wakes.
4. Test again after 15 minutes idle; expect the first API request to be slow while Render wakes the service.
5. Export the free Postgres database before its 30-day expiration if the preview's data must be retained. Render does not provide backups for its Free Postgres plan.

## Path to a production deployment

For a production launch, move to hosting with a persistent API filesystem or external object storage, a database that does not expire, automated backups, monitored recovery, and enough API memory for raster sampling. The current free Render setup intentionally has cold starts, restart risk, and a 30-day database lifecycle.
