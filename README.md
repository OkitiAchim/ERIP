# ERIP — Environmental Risk Intelligence Platform

A clean-slate MVP for localized environmental intelligence, starting with Akure, Nigeria.

## Product direction

ERIP combines public environmental datasets into an evidence-first spatial risk interface. The initial MVP focuses on flood susceptibility, urban heat exposure, and environmental pollution/exposure. Community reporting is designed as a later evidence layer rather than the initial source of truth.

## MVP success criteria

A user can:

1. Open the platform and understand the purpose immediately.
2. Explore Akure on an interactive map.
3. Toggle environmental risk/data layers.
4. Select a location and inspect its risk profile.
5. See the evidence and data source behind each risk assessment.
6. See data freshness and methodology.
7. Use the platform comfortably on desktop and mobile.

## Initial stack

- React + Vite (JavaScript)
- Tailwind CSS
- shadcn/ui components
- React Router
- TanStack Query for server state
- Lucide icons
- MapLibre for interactive maps
- PostgreSQL + PostGIS in the backend phase
- Node.js API in the backend phase
- Python for environmental/geospatial preprocessing

## Architecture principle

Keep UI state, server state, domain logic, geospatial processing and external data access separate. Do not create a large global store by default.

## Repository layout

This GitHub repository is the ERIP monorepo. The React/Vite frontend remains at the repository root to preserve the initial commit; `backend/` contains the Node.js/PostGIS API; `pipeline/` contains Python geospatial preparation and screening scripts; `data/` contains the source register and README. Raster inputs, generated outputs, archives, backups, virtual environments, and local `.env` files are excluded from Git. Keep authoritative data in a local or hosted data volume and set `ERIP_DATA_DIR` to that directory.

The current preview target is Netlify for the frontend and Render Free for the API and PostGIS database. The API sleeps when idle, and its Free Postgres database expires after 30 days without managed backups, so this setup is not production-ready. See [the Netlify and Render deployment guide](docs/netlify-render-deployment.md) and [the recovery runbook](docs/deployment_runbook.md).

## Local development

1. Configure PostgreSQL/PostGIS and copy `backend/.env.example` to the ignored `backend/.env`; set the local API and migration database URLs and `ERIP_DATA_DIR`.
2. In `backend/`, run `npm ci`, `npm run db:sync`, then `npm start`.
3. From the repository root, run `npm ci` and `npm run dev`. The Vite `/api` proxy defaults to `http://127.0.0.1:8791`; override it with `ERIP_API_PROXY_TARGET` when needed.
4. For Python processing, create a virtual environment, install `requirements.txt`, set `ERIP_DATA_DIR`, then run the desired script in `pipeline/`.

See [backend setup](backend/README.md), [deployment runbook](docs/deployment_runbook.md), and [data notes](data/README.md) for details.
The responsive project-grounded assistant and server-side map-profile context are implemented. Provider-backed answers remain gated on selecting a provider and adding its backend-only settings in Render; see the [assistant implementation and release plan](docs/assistant-implementation-plan.md).

## Four-week schedule

### Week 1 — Foundation + data audit

**Goal:** clean architecture, premium UI shell, and a confirmed data plan.

- Day 1: project setup, Git repository, routing, folder conventions, environment strategy.
- Day 2: shadcn foundation, dark theme, typography, spacing, reusable UI primitives.
- Day 3: app shell, navigation, responsive layout, overview page.
- Day 4: map UX prototype, search, layer-control design, location side panel design.
- Day 5: audit available Akure/Nigeria datasets: elevation, rainfall, land cover, population, water bodies, infrastructure, waste/environmental datasets.
- Day 6: select initial sources, document licenses/coverage/update frequency, define data dictionary.
- Day 7: architecture review and freeze MVP scope.

**Deliverable:** polished UI shell + documented data-source plan.

### Week 2 — Geospatial data foundation

**Goal:** put real public data behind the interface.

- Day 8: choose map provider and integrate base map.
- Day 9: Akure study-area boundary + geospatial data model.
- Day 10: elevation/terrain layer.
- Day 11: rainfall/climate layer.
- Day 12: land-cover/satellite layer.
- Day 13: population/exposure + OpenStreetMap context layers.
- Day 14: map layer controls, legends, source attribution, loading/error states.

**Deliverable:** real Akure data visible and navigable on the map.

### Week 3 — Risk intelligence

**Goal:** turn raw data into interpretable risk layers.

- Day 15: define transparent flood-susceptibility methodology.
- Day 16: implement flood layer + location-level evidence.
- Day 17: define/implement heat-exposure methodology.
- Day 18: implement heat layer + evidence.
- Day 19: define/implement pollution/environmental-exposure layer using available evidence.
- Day 20: location intelligence panel, risk indicators, confidence/evidence states.
- Day 21: test calculations, edge cases and data gaps; remove unsupported claims.

**Deliverable:** three functioning risk domains with visible evidence.

### Week 4 — Productization + MVP release

**Goal:** make the system usable, defensible and deployable.

- Day 22: overview analytics and risk summaries.
- Day 23: Data Sources + Methodology pages.
- Day 24: responsive/mobile pass, keyboard navigation and accessibility.
- Day 25: performance, caching, map optimization and error handling.
- Day 26: visual polish, micro-interactions, empty/skeleton states.
- Day 27: deployment, environment variables, production testing.
- Day 28: documentation, screenshots/demo flow, MVP review and backlog for community reporting.

**Deliverable:** deployed MVP that demonstrates real environmental data, spatial risk layers and transparent evidence.

## Phase 2 — Community intelligence

After the public-data MVP is stable:

`community report → moderation/verification → evidence record → risk context`

Reports should not automatically change risk classifications. They become an additional evidence stream with a clear verification status.
