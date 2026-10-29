const API_BASE = (import.meta.env.VITE_ERIP_API_URL || "").replace(/\/$/, "");

export function apiUrl(path) {
  return `${API_BASE}${path}`;
}

async function getJson(path) {
  const response = await fetch(apiUrl(path));
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || `ERIP API returned ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return body;
}

export function getLayerCatalog() {
  return getJson("/api/layers");
}

export function getAnalytics() {
  return getJson("/api/analytics");
}

export function getBoundary() {
  return getJson("/api/boundary");
}

export function getLocationProfile(longitude, latitude) {
  const params = new URLSearchParams({ lng: longitude, lat: latitude });
  return getJson(`/api/location-profile?${params}`);
}

export async function postAssistantChat(payload, signal) {
  const response = await fetch(apiUrl("/api/assistant/chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message || body.error || `ERIP assistant returned ${response.status}`);
    error.status = response.status;
    error.code = body.code;
    error.body = body;
    throw error;
  }
  return body;
}
