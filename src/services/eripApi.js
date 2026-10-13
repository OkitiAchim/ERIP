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

export function getBoundary() {
  return getJson("/api/boundary");
}

export function getLocationProfile(longitude, latitude) {
  const params = new URLSearchParams({ lng: longitude, lat: latitude });
  return getJson(`/api/location-profile?${params}`);
}
