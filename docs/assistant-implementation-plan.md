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

### Stage 4 — Acceptance, provider setup, and deployment (completed)

The selected provider is Cloudflare Workers AI Free. Its endpoint is OpenAI-compatible and fits the existing backend adapter. The pilot model is `@cf/zai-org/glm-4.7-flash`, listed by Cloudflare as available on Workers Free; the free quota is 10,000 Neurons per day and requests fail when the Free allocation is exhausted. Cloudflare states that standard inference prompts are not retained after processing and are not used to train models; the model itself is supplied by a third party and has its own license terms. The ERIP cap is reduced to 5 provider calls per process per ten-minute window. Reference: [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Chat Completions API](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/), and [data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/).

**Stage 4.1 — Provider and policy review (complete):** selected Cloudflare Workers AI Free, reviewed its free allowance, model eligibility, API compatibility, and data-usage terms.

**Stage 4.2 — Configuration and live provider acceptance (complete):** configured the Cloudflare endpoint and model in Render, with the API token stored only as a Render secret. Live model generation succeeded after disabling GLM reasoning output and using `max_completion_tokens`; the provider timeout is 30 seconds. The per-process request cap remains five calls per ten-minute window.

**Stage 4.3 — Render and Netlify deployment (complete):** Render is connected to `https://erip-api.onrender.com`; Netlify uses that API origin and the backend allows the deployed Netlify origin. Commit `57674a15f25e705f24286dfcd977f454dd91f93e` is live on Render and published on Netlify.

**Stage 4.4 — Live acceptance (complete):** verified the production assistant against ERIP study-area records, an out-of-scope question, and a selected map location. The map-context response returned the sampled value at `7.26607, 5.18578` (0.893, upper relative), displayed supporting sources, and repeated the limits: the index is not flood probability, depth, extent, timing, or a warning. Render recorded the live assistant request as HTTP 200 in 7.17 seconds. A desktop browser flow was verified; no separate real-device mobile assistant acceptance run was performed.

**Release gate: passed.** Provider credentials remain in Render; the live endpoint and interface return sourced, project-grounded answers and preserve screening caveats. The assistant is operational on the configured free tiers, subject to their quotas, availability, and cold-start behavior.
## Current implementation limits

The assistant is live on Cloudflare Workers AI Free, with a five-call-per-process cap in each ten-minute window. Render's free instance can spin down after inactivity, adding 50 seconds or more before the next request. Cloudflare's daily free allocation is 10,000 Neurons; reaching the allocation can make provider-backed answers unavailable until the quota resets. The assistant uses tracked ERIP records, the runtime layer catalog when present, and server-sampled map profiles. Its geographic evidence remains limited to the current Akure South study area. Screening outputs remain relative and unvalidated against an independent flood-event inventory; the assistant cannot turn them into a flood forecast or probability.
## Verification snapshot — 28 October 2026

- Backend `npm run check`: passed after the provider response handling fix.
- Frontend `npm run build` and `npm run lint`: passed in the implementation work; the build retains the existing large MapLibre/RiskMap chunk advisory.
- Mock-provider endpoint acceptance passed for source-backed replies, source references, out-of-scope refusal without a provider call, provider failures, request caps, oversized messages, and CORS preflight.
- Live Cloudflare-backed answer to a study-area question returned ERIP's current Akure South scope.
- An out-of-scope question returned the deterministic scope refusal without requiring model generation.
- Live map-context answer used the selected location profile at `7.26607, 5.18578`, reported the sampled susceptibility value and its interpretation limits, and included source records. Render logged the request as HTTP 200 (7,171.5 ms).
- Cloudflare GLM-4.7-Flash initially returned no usable final text because reasoning output consumed the completion allowance. The deployed fix uses `max_completion_tokens`, sets `chat_template_kwargs.enable_thinking=false`, and allows 30 seconds for provider responses.
- Render reports the backend deployment as Live; Netlify reports the same source commit as Published.
- The live map test used existing ERIP runtime profile values; it does not validate the susceptibility method against observed flood events or expand coverage beyond Akure South.

