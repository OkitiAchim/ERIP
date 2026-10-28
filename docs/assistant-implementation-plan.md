# ERIP project assistant: review and staged implementation

## Review snapshot

Reviewed the React/Vite frontend, Node HTTP API, PostgreSQL/PostGIS metadata adapter, data inventory, source register, and screening methodology on 28 October 2026.

- The frontend already has a shared application shell and a small API client in `src/services/eripApi.js`; it does not yet have a chat interface.
- The backend is a dependency-light Node HTTP server. It reads layer/source metadata from the generated `layer_catalog.json` and, when configured, PostgreSQL/PostGIS. Raster assets are files sampled by the existing Python location-profile service.
- The tracked data inventory documents Akure South, HydroSHEDS N00E000, SRTM, ESA WorldCover 2021, WorldPop 2020, CHIRPS monthly rainfall for 1991–2020, and OSM context. The source register contains per-file raster metadata.
- The flood method explicitly describes a relative, unvalidated screening index. It is not flood probability, depth, extent, forecast, or warning. CHIRPS is historical monthly context at about 5 km; it is not event rainfall. No independent flood inventory is documented for validation. Heat data has not been acquired and measured local pollution observations are unavailable.
- The runtime `layer_catalog.json` is not present in this checkout at the expected local path. Therefore the assistant must be able to answer grounded project and raster-inventory questions from tracked documentation, while using the runtime catalog only when it is present. Actual map-cell values require the existing location-profile service and are a separate integration step.
- The API currently accepts GET only for public data routes and has no assistant/provider configuration. There is no model key in this change; provider credentials must remain backend environment variables.

## Four stages

### Stage 1 — Review and establish the trusted knowledge source (completed)

Create a source-grounded knowledge layer from tracked project documentation and the GeoTIFF source register. Include study-area scope, dataset inventory, layer/method descriptions, architecture, known gaps, and explicit interpretation limits. When the generated runtime catalog is available, add its current layer metadata. Treat the incorrect N00E050 HydroSHEDS files as reference-only; N00E000 is the tile recorded as covering Akure South.

**Acceptance:** knowledge records have human-readable source references; answers can distinguish unavailable project evidence from questions outside ERIP scope; raster metadata is sourced from the register rather than guessed.

### Stage 2 — Add a guarded backend Q&A endpoint (completed)

Add `POST /api/assistant/chat`. It retrieves a small set of matching ERIP records, sends only those records and the user question to a configured OpenAI-compatible chat-completions endpoint, and returns the answer with source references. If retrieval finds no evidence, it returns a deterministic in-scope data-gap or out-of-scope response without calling the model. Validate and limit request size, apply a conservative per-process request cap, and keep all provider settings server-side.

**Acceptance:** no raw raster files or arbitrary SQL are sent to the model; unsupported questions do not get a model-generated answer; responses include retrieved source references; an absent provider configuration returns a clear service-unavailable response.

### Stage 3 — Add the responsive dashboard chat and map context (completed)

Added an accessible chat entry point and responsive conversation panel to the existing application shell. The selected layer and clicked map location travel as context. For a map location, the backend calls the existing location-profile sampler and passes that server-sampled result to the model; client-supplied raster values are never accepted as authoritative. The panel shows returned source references, keyboard controls, loading/errors, and informs users that messages go to the configured provider.

**Acceptance:** implementation reviewed for mobile and desktop layout, loading/error states, source display, Escape/keyboard controls, server-side point sampling, and a clear provider-unavailable state. Build and lint checks are recorded in the release section below.

### Stage 4 — Acceptance, provider setup, and deployment (approved; release in progress)

The selected provider is Cloudflare Workers AI Free. Its endpoint is OpenAI-compatible and fits the existing backend adapter. The pilot model is `@cf/zai-org/glm-4.7-flash`, currently listed by Cloudflare as available on Workers Free; the free quota is 10,000 Neurons per day and requests fail when the Free allocation is exhausted. Cloudflare states that standard inference prompts are not retained after processing and are not used to train models; the model itself is supplied by a third party and has its own license terms. The ERIP cap is reduced to 5 provider calls per process per ten-minute window. Reference: [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Chat Completions API](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/), and [data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/).

**Stage 4.1 — Provider and policy review (complete):** selected Cloudflare Workers AI Free, reviewed its free allowance, model eligibility, API compatibility, and data-usage terms.

**Stage 4.2 — Configuration and acceptance (local preparation complete; live check blocked):** deployment templates now use the Cloudflare endpoint/model and low request cap. A real provider call still requires the Cloudflare account ID and a scoped Workers AI Read API token; the dashboard currently requires sign-in. Mock/local checks can validate the adapter contract but do not substitute for a real provider response.

**Stage 4.3 — Render and Netlify configuration (pending):** after stage 4.2 succeeds against Cloudflare, add the endpoint/model/token to Render, confirm the API URL and exact CORS origin, and configure the Netlify frontend API URL if missing.

**Stage 4.4 — Deploy and live acceptance (pending):** deploy both services and verify the live chat, source references, map profile context, screening caveats, error handling, and mobile behavior.

**Release gate:** production secrets are stored only in Render; the live endpoint and UI return grounded answers with citations and preserve ERIP's screening caveats. No Cloudflare API token or account ID is available in this session, so no real provider response or deploy has been made.

## Current implementation limits

The responsive chat, backend retrieval, and server-side map sampling are implemented. Until an operator configures a compatible provider URL, model, and API key in the backend environment, questions needing model generation return a clear service-unavailable response. The Netlify frontend build also needs `VITE_ERIP_API_URL` set to the Render API origin, while Render `CORS_ORIGINS` must include the deployed frontend origin.

## Verification snapshot — 28 October 2026

- Backend `npm run check`: passed.
- Frontend `npm run build`: passed; Vite reports the existing large MapLibre/RiskMap chunk advisory.
- Frontend `npm run lint`: passed after fixing browser/Node global references and the map-context hook dependency.
- Mock-provider endpoint acceptance passed for source-backed replies, out-of-scope refusal, provider failures, request caps, oversized messages, and CORS preflight. This does not validate a real model's answer quality.
- Local runtime rasters are absent, so an actual point-profile sample was not testable here. The route uses the same sampler as the existing map-profile API.
- This turn's `npm run check` (backend), `npm run lint`, and `npm run build` passed. The build retains the existing large MapLibre/RiskMap chunk advisory.
- A local API-to-mock-provider acceptance run passed for a source-grounded answer, source references, out-of-scope refusal without a provider call, the Cloudflare model ID, and the five-call cap. It does not establish real Cloudflare connectivity or model quality.
- Provider-backed live answer checks and deployment remain pending Cloudflare account access, a scoped Workers AI Read token, and Render/Netlify dashboard configuration.
