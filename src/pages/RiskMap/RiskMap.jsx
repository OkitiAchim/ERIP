import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { AlertCircle, Layers3, MapPin, SlidersHorizontal, X } from "lucide-react";
import * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { apiUrl, getLayerCatalog, getLocationProfile } from "@/services/eripApi";
import MethodologyTooltip from "@/components/MethodologyTooltip";
import { useAssistantContext } from "@/components/assistant/AssistantContext";

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const number = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : "—";
const layerStatus = {
  susceptibility: { label: "Susceptibility · unvalidated", note: "Relative index; not validated against observed flood events." },
  drainage: { label: "Drainage proxy", note: "Upstream-cell percentile; not discharge or channel capacity." },
  slope: { label: "Terrain slope", note: "Derived from SRTM terrain; not flood depth." },
  "built-up": { label: "Built-up runoff proxy", note: "2021 land-cover fraction; not measured imperviousness." },
  population: { label: "Population estimate · 2020", note: "Modeled exposure estimate, not a current census." },
  rainfall: { label: "Historical rainfall · 1991–2020", note: "Mean annual rainfall on the native ~5 km CHIRPS grid; not event rainfall or a storm forecast." },
  buildings: { label: "OSM buildings", note: "Building coverage and extraction date are not confirmed." },
};

function LayerCatalogPanel({ catalogQuery, availableLayers, activeLayers, toggleLayer, onClose }) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Layers3 className="size-4 text-neutral-400" />
          <h2 id={onClose ? "mobile-layer-panel-title" : undefined} className="text-xs font-medium text-neutral-200">Available layers</h2>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close map layer controls" className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/[0.08] text-neutral-300 transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200">
            <X className="size-4" />
          </button>
        )}
      </div>
      {catalogQuery.isLoading && <p className="mt-4 text-xs text-neutral-500">Loading the local layer catalog…</p>}
      {catalogQuery.isError && <div className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-xs text-rose-200"><AlertCircle className="mb-2 size-4" />Start the ERIP local API to load data layers.</div>}
      <div className="mt-3 space-y-1">
        {availableLayers.map((layer) => (
          <label key={layer.id} className="flex min-h-12 cursor-pointer gap-3 rounded-lg p-3 transition hover:bg-white/[0.04]">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-amber-300" checked={activeLayers.includes(layer.id)} onChange={() => toggleLayer(layer.id)} />
            <span className="min-w-0">
              <span className="block text-xs font-medium text-neutral-200">{layer.title}</span>
              <span className="mt-1 block text-[10px] leading-4 text-neutral-500">{layer.units}</span>
              <span className="mt-1 block text-[10px] leading-4 text-neutral-600">{layer.source_date} · {layer.analysis_resolution}</span>
            </span>
          </label>
        ))}
      </div>
      {catalogQuery.data?.not_available?.length > 0 && <div className="mt-4 border-t border-white/[0.06] pt-3"><p className="text-[10px] uppercase tracking-wider text-neutral-600">Data gaps</p>{catalogQuery.data.not_available.map((item) => <p key={item.id} className="mt-2 text-[10px] leading-4 text-neutral-600">{item.title}: {item.reason}</p>)}</div>}
      <div className="my-4 border-t border-white/[0.06]" />
      <p className="text-[10px] uppercase tracking-wider text-neutral-600">Legend</p>
      {availableLayers.filter((layer) => activeLayers.includes(layer.id)).map((layer) => (
        <div key={layer.id} className="mt-2 space-y-1 text-[10px] text-neutral-400">
          <p className="text-neutral-300">{layer.title}</p>
          {layer.id === "rainfall" ? (
            <>
              <div
                role="img"
                aria-label="Relative rainfall scale: saturated cyan indicates lower mean annual rainfall and pale blue indicates higher mean annual rainfall."
                className="h-2 rounded-full border border-white/10"
                style={{ background: "linear-gradient(to right, #00e5ff, #38bdf8, #f0f9ff)" }}
              />
              <div className="flex justify-between gap-3 text-[10px] text-neutral-400">
                <span>Lower mean annual rainfall</span>
                <span className="text-right">Higher mean annual rainfall</span>
              </div>
              <p className="text-[10px] text-neutral-500">Saturated cyan → pale blue · mm/year</p>
            </>
          ) : (layer.legend || []).map((entry) => (
            <div key={entry.label} className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ backgroundColor: entry.color }} />{entry.label}
            </div>
          ))}
        </div>
      ))}
      <p className="mt-4 text-[10px] leading-4 text-neutral-600">Rainfall shows average annual totals for 1991–2020 on the native ~5 km CHIRPS grid, clipped to the study area. It is long-term context, not event rainfall or a storm forecast. <MethodologyTooltip>The susceptibility layer is relative and has not been validated with flood-event observations.</MethodologyTooltip></p>
      {catalogQuery.data?.weight_sensitivity && <p className="mt-2 text-[10px] leading-4 text-neutral-600">Upper-tertile overlap in the weight sensitivity runs: {catalogQuery.data.weight_sensitivity.upper_tertile_jaccard_min.toFixed(2)}–{catalogQuery.data.weight_sensitivity.upper_tertile_jaccard_max.toFixed(2)}.</p>}
    </>
  );
}

export default function RiskMap() {
  const location = useLocation();
  const { setMapContext } = useAssistantContext();
  const mapContainer = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const handledSearchKey = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [layerLoadStatus, setLayerLoadStatus] = useState({ sourceId: "", message: "", canRetry: false });
  const [showBoundary, setShowBoundary] = useState(true);
  const [mapSettingsOpen, setMapSettingsOpen] = useState(false);
  const [mobileLayerPanelOpen, setMobileLayerPanelOpen] = useState(false);
  const [activeLayers, setActiveLayers] = useState(["susceptibility"]);
  const [selectedPoint, setSelectedPoint] = useState(null);
  const imageSpecs = useRef(new Map());
  const retryLayerRef = useRef(null);
  const mobileLayerButtonRef = useRef(null);
  const catalogQuery = useQuery({ queryKey: ["erip-layer-catalog"], queryFn: getLayerCatalog, staleTime: 60_000, retry: 1 });
  const profileQuery = useQuery({
    queryKey: ["erip-location-profile", selectedPoint?.lng, selectedPoint?.lat],
    queryFn: () => getLocationProfile(selectedPoint.lng, selectedPoint.lat),
    enabled: Boolean(selectedPoint),
    retry: false,
  });

  useEffect(() => {
    if (!mobileLayerPanelOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setMobileLayerPanelOpen(false);
      mobileLayerButtonRef.current?.focus();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileLayerPanelOpen]);

  useEffect(() => {
    if (!mapContainer.current || map.current) return undefined;
    const currentImageSpecs = imageSpecs.current;
    const apiKey = import.meta.env.VITE_MAPTILER_API_KEY;
    if (!apiKey) {
      setMapError("The basemap key is not configured. Add VITE_MAPTILER_API_KEY to the local frontend environment.");
      return undefined;
    }
    const instance = new maplibregl.Map({
      container: mapContainer.current,
      style: `https://api.maptiler.com/maps/streets-v2-dark/style.json?key=${apiKey}`,
      center: [5.1955, 7.2571], zoom: 11, attributionControl: false,
    });
    map.current = instance;
    instance.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: true }), "bottom-right");
    const retryAttempts = new Map();
    const retryTimers = new Map();
    const retryDelays = [1000, 3000, 8000, 15000, 30000];
    const clearRetry = (sourceId) => {
      const timer = retryTimers.get(sourceId);
      if (timer) window.clearTimeout(timer);
      retryTimers.delete(sourceId);
      retryAttempts.delete(sourceId);
    };
    const retryImage = (sourceId) => {
      const spec = currentImageSpecs.get(sourceId);
      if (!spec) return false;
      const attempt = (retryAttempts.get(sourceId) || 0) + 1;
      if (attempt > retryDelays.length) {
        setLayerLoadStatus({
          sourceId,
          message: `${spec.title} could not load after several attempts. Check your connection and retry.`,
          canRetry: true,
        });
        return true;
      }

      retryAttempts.set(sourceId, attempt);
      setLayerLoadStatus({
        sourceId,
        message: `Reconnecting to ${spec.title.toLowerCase()}…`,
        canRetry: false,
      });
      const previousTimer = retryTimers.get(sourceId);
      if (previousTimer) window.clearTimeout(previousTimer);
      const delay = retryDelays[attempt - 1];
      const timer = window.setTimeout(() => {
        const source = instance.getSource(sourceId);
        if (!source) return;
        const retryUrl = new window.URL(spec.url, window.location.origin);
        retryUrl.searchParams.set("_erip_retry", String(Date.now()));
        source.updateImage({ url: retryUrl.toString(), coordinates: spec.coordinates });
      }, delay);
      retryTimers.set(sourceId, timer);
      return true;
    };
    retryLayerRef.current = (sourceId) => {
      const spec = currentImageSpecs.get(sourceId);
      const source = instance.getSource(sourceId);
      if (!spec || !source) return;
      clearRetry(sourceId);
      setLayerLoadStatus({
        sourceId,
        message: `Retrying ${spec.title.toLowerCase()}…`,
        canRetry: false,
      });
      const retryUrl = new window.URL(spec.url, window.location.origin);
      retryUrl.searchParams.set("_erip_retry", String(Date.now()));
      source.updateImage({ url: retryUrl.toString(), coordinates: spec.coordinates });
    };

    instance.once("load", () => {
      instance.addSource("akure-south-boundary", { type: "geojson", data: apiUrl("/api/boundary") });
      instance.addLayer({ id: "akure-south-fill", type: "fill", source: "akure-south-boundary", paint: { "fill-color": "#f8fafc", "fill-opacity": 0.025 } });
      instance.addLayer({ id: "akure-south-outline", type: "line", source: "akure-south-boundary", paint: { "line-color": "#e5e7eb", "line-width": 1.5, "line-opacity": 0.85 } });
      setMapReady(true);
      instance.resize();
    });
    instance.on("error", (event) => {
      const sourceId = event?.sourceId;
      if (sourceId && currentImageSpecs.has(sourceId) && retryImage(sourceId)) return;
      if (event?.error?.message) setMapError("The map encountered a loading problem. Check your connection and reload the map.");
    });
    instance.on("sourcedata", (event) => {
      if (!currentImageSpecs.has(event.sourceId) || event.sourceDataType !== "metadata") return;
      clearRetry(event.sourceId);
      setLayerLoadStatus((current) => current.sourceId === event.sourceId
        ? { sourceId: "", message: "", canRetry: false }
        : current);
      setMapError("");
    });
    instance.on("click", (event) => {
      const point = { lng: Number(event.lngLat.lng.toFixed(5)), lat: Number(event.lngLat.lat.toFixed(5)) };
      setSelectedPoint(point);
      marker.current?.remove();
      marker.current = new maplibregl.Marker({ color: "#f43f5e" }).setLngLat([point.lng, point.lat]).addTo(instance);
    });
    const resizeObserver = new ResizeObserver(() => instance.resize());
    resizeObserver.observe(mapContainer.current);
    return () => {
      resizeObserver.disconnect();
      for (const timer of retryTimers.values()) window.clearTimeout(timer);
      retryTimers.clear();
      currentImageSpecs.clear();
      retryLayerRef.current = null;
      marker.current?.remove();
      instance.remove();
      map.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const target = location.state?.searchTarget;
    const instance = map.current;
    if (!mapReady || !instance || !target || handledSearchKey.current === location.key) return;
    handledSearchKey.current = location.key;
    const point = { lng: Number(target.lng.toFixed(5)), lat: Number(target.lat.toFixed(5)), label: target.label };
    instance.flyTo({ center: [point.lng, point.lat], zoom: Math.max(instance.getZoom(), 14), essential: true });
    setSelectedPoint(point);
    marker.current?.remove();
    marker.current = new maplibregl.Marker({ color: "#f43f5e" }).setLngLat([point.lng, point.lat]).addTo(instance);
  }, [location.key, location.state, mapReady]);

  useEffect(() => {
    const instance = map.current;
    if (!mapReady || !instance || !catalogQuery.data) return;
    for (const layer of catalogQuery.data.layers.filter((item) => item.available && item.image_url)) {
      const sourceId = `erip-image-${layer.id}`;
      const layerId = `erip-layer-${layer.id}`;
      const imageUrl = apiUrl(layer.image_url);
      imageSpecs.current.set(sourceId, { url: imageUrl, coordinates: layer.image_bounds, title: layer.title });
      if (!instance.getSource(sourceId) && !activeLayers.includes(layer.id)) continue;
      if (!instance.getSource(sourceId)) instance.addSource(sourceId, { type: "image", url: imageUrl, coordinates: layer.image_bounds });
      if (!instance.getLayer(layerId)) {
        instance.addLayer({ id: layerId, type: "raster", source: sourceId, paint: { "raster-opacity": layer.id === "rainfall" ? 0.98 : 0.78, "raster-resampling": "nearest" }, layout: { visibility: "none" } }, "akure-south-outline");
      }
      instance.setLayoutProperty(layerId, "visibility", activeLayers.includes(layer.id) ? "visible" : "none");
    }
  }, [activeLayers, catalogQuery.data, mapReady]);

  useEffect(() => {
    const instance = map.current;
    if (!mapReady || !instance) return;
    const visibility = showBoundary ? "visible" : "none";
    for (const id of ["akure-south-fill", "akure-south-outline"]) {
      if (instance.getLayer(id)) instance.setLayoutProperty(id, "visibility", visibility);
    }
  }, [mapReady, showBoundary]);

  const availableLayers = catalogQuery.data?.layers || [];
  const selectedStatuses = activeLayers.map((id) => ({ id, ...layerStatus[id] })).filter((item) => item.label);
  const selectedAssistantLayer = availableLayers.find((layer) => layer.id === activeLayers[activeLayers.length - 1]);
  useEffect(() => {
    setMapContext({
      studyArea: catalogQuery.data?.study_area || "Akure South LGA",
      layerId: selectedAssistantLayer?.id || null,
      layerTitle: selectedAssistantLayer?.title || "",
      location: selectedPoint ? {
        lng: selectedPoint.lng,
        lat: selectedPoint.lat,
        label: selectedPoint.label || "",
      } : null,
    });
  }, [catalogQuery.data?.study_area, selectedAssistantLayer?.id, selectedAssistantLayer?.title, selectedPoint, setMapContext]);
  useEffect(() => () => setMapContext(null), [setMapContext]);
  const statusLabel = selectedStatuses.length === 0
    ? "No data layers selected"
    : selectedStatuses.length === 1
      ? selectedStatuses[0].label
      : selectedStatuses.some((item) => item.id === "susceptibility")
        ? `Mixed layers · susceptibility unvalidated`
        : `${selectedStatuses.length} layers active`;
  const statusDescription = selectedStatuses.length
    ? selectedStatuses.map((item) => `${item.label}: ${item.note}`).join("\n")
    : "Turn on a map layer to view its data context.";
  const toggleLayer = (id) => setActiveLayers((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const focusLocation = (point = selectedPoint) => {
    if (!map.current) return;
    map.current.easeTo({
      center: point ? [point.lng, point.lat] : [5.1955, 7.2571],
      zoom: point ? Math.max(map.current.getZoom(), 14) : 11,
      duration: 700,
    });
  };
  const locationLabel = selectedPoint
    ? selectedPoint.label || `${selectedPoint.lat}, ${selectedPoint.lng}`
    : "Akure South";

  return (
    <section className="flex min-h-[calc(100vh-8rem)] flex-col gap-4">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-neutral-600">Spatial intelligence</p><h1 className="text-2xl font-semibold tracking-tight text-white">Risk Map</h1><p className="mt-1.5 max-w-xl text-sm text-neutral-500">Explore Akure South screening layers and click a location for its supporting data.</p></div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => focusLocation()} title={selectedPoint ? "Focus the selected map location" : "Focus the Akure South study area"} aria-label={selectedPoint ? `Focus selected location ${locationLabel}` : "Focus Akure South study area"} className="flex h-9 max-w-[min(45vw,300px)] items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 text-xs text-neutral-300 transition hover:border-white/15 hover:bg-white/[0.04]">
            <MapPin className="size-3.5 shrink-0 text-amber-200" />
            <span className="truncate">{locationLabel}</span>
          </button>
          <span role="status" className={`max-w-[min(48vw,360px)] truncate rounded-lg border px-3 py-2 text-[10px] uppercase tracking-wide ${selectedStatuses.some((item) => item.id === "susceptibility") ? "border-amber-400/20 bg-amber-400/5 text-amber-200" : "border-white/10 bg-white/[0.03] text-neutral-300"}`}><MethodologyTooltip className="truncate" description={`Compares locations within the study area using available terrain, drainage, and land-cover data. It has not been validated against observed floods and is not a flood probability or forecast. ${statusDescription.replaceAll("\n", ". ")}`}>{statusLabel}</MethodologyTooltip></span>
          <div className="relative">
            <button type="button" onClick={() => setMapSettingsOpen((open) => !open)} aria-expanded={mapSettingsOpen} aria-controls="risk-map-settings" aria-label="Map settings" className="grid size-9 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.02] text-neutral-400 transition hover:border-white/15 hover:bg-white/[0.04] hover:text-white"><SlidersHorizontal className="size-4" /></button>
            {mapSettingsOpen && <div id="risk-map-settings" className="absolute right-0 top-11 z-20 w-64 rounded-xl border border-white/10 bg-[#090909]/[0.98] p-3 shadow-2xl backdrop-blur-xl">
              <p className="px-1 text-[10px] uppercase tracking-wider text-neutral-500">Map settings</p>
              <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg px-1 py-2 text-xs text-neutral-300">
                <input type="checkbox" checked={showBoundary} onChange={(event) => setShowBoundary(event.target.checked)} className="size-3.5 accent-amber-300" />
                Show Akure South boundary
              </label>
              <div className="my-1 border-t border-white/[0.07]" />
              <button type="button" onClick={() => { focusLocation(null); setMapSettingsOpen(false); }} className="w-full rounded-lg px-2 py-2 text-left text-xs text-neutral-300 transition hover:bg-white/[0.06]">Recenter Akure South</button>
              {selectedPoint && <button type="button" onClick={() => { focusLocation(selectedPoint); setMapSettingsOpen(false); }} className="w-full rounded-lg px-2 py-2 text-left text-xs text-neutral-300 transition hover:bg-white/[0.06]">Focus selected location</button>}
            </div>}
          </div>
        </div>
      </div>

      <div className="grid h-[calc(100vh-12rem)] min-h-[520px] grid-cols-1 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#090909] lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden overflow-y-auto p-4 lg:block lg:border-r lg:border-white/[0.07]">
          <LayerCatalogPanel catalogQuery={catalogQuery} availableLayers={availableLayers} activeLayers={activeLayers} toggleLayer={toggleLayer} />
        </aside>

        <div className="relative h-full min-h-[520px] overflow-hidden"><div ref={mapContainer} className="absolute inset-0 h-full w-full" />
          <button ref={mobileLayerButtonRef} type="button" onClick={() => setMobileLayerPanelOpen((open) => !open)} aria-expanded={mobileLayerPanelOpen} aria-controls="mobile-layer-panel" aria-label={mobileLayerPanelOpen ? "Close map layer controls" : `Open map layer controls; ${availableLayers.length} layers available`} className="absolute right-4 top-4 z-20 flex min-h-11 items-center gap-2 rounded-lg border border-white/10 bg-[#090909]/95 px-3 text-xs font-medium text-neutral-200 shadow-lg backdrop-blur transition hover:bg-[#171717] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 lg:hidden">
            <Layers3 className="size-4 text-amber-200" /><span>Layers</span><span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-neutral-300">{activeLayers.length}</span>
          </button>
          <div id="mobile-layer-panel" hidden={!mobileLayerPanelOpen} role="region" aria-labelledby="mobile-layer-panel-title" className={`absolute inset-x-0 bottom-0 z-20 max-h-[76%] overflow-y-auto overscroll-contain rounded-t-2xl border border-white/10 bg-[#090909]/[0.98] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl backdrop-blur-xl lg:hidden ${mobileLayerPanelOpen ? "block" : "hidden"}`}>
            <LayerCatalogPanel catalogQuery={catalogQuery} availableLayers={availableLayers} activeLayers={activeLayers} toggleLayer={toggleLayer} onClose={() => setMobileLayerPanelOpen(false)} />
          </div>
          {mapError && !layerLoadStatus.message && <div role="status" className="absolute left-4 top-16 z-10 max-w-sm rounded-lg border border-amber-300/20 bg-[#111]/95 p-3 text-xs text-amber-100 lg:top-4">{mapError}</div>}
          {layerLoadStatus.message && (
            <div role="status" aria-live="polite" className="absolute left-4 top-16 z-10 flex max-w-[min(24rem,calc(100%-2rem))] items-center gap-3 rounded-lg border border-amber-300/20 bg-[#111]/95 p-3 text-xs text-amber-100 lg:top-4">
              <span>{layerLoadStatus.message}</span>
              {layerLoadStatus.canRetry && (
                <button
                  type="button"
                  onClick={() => retryLayerRef.current?.(layerLoadStatus.sourceId)}
                  className="min-h-9 shrink-0 rounded-md border border-white/10 px-3 text-xs text-white transition hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
                >
                  Retry layer
                </button>
              )}
            </div>
          )}
          {profileQuery.isFetching && <div className="absolute left-4 top-4 z-10 rounded-lg bg-[#090909]/90 px-3 py-2 text-xs text-neutral-300">Reading location evidence…</div>}
          {selectedPoint && (profileQuery.data || profileQuery.error) && <div className="scrollbar-hidden overscroll-contain absolute bottom-4 left-4 z-10 max-h-[55%] w-[min(340px,calc(100%-2rem))] overflow-y-auto rounded-xl border border-white/10 bg-[#090909]/95 p-4 shadow-2xl backdrop-blur">
            <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] uppercase tracking-wider text-neutral-600">Location profile</p>{selectedPoint.label && <p className="mt-1 line-clamp-2 text-xs text-neutral-300">{selectedPoint.label}</p>}<p className="mt-1 text-xs text-neutral-500">{selectedPoint.lat}, {selectedPoint.lng}</p></div><button type="button" onClick={() => { setSelectedPoint(null); marker.current?.remove(); }} className="text-xs text-neutral-500 hover:text-white">Close</button></div>
            {profileQuery.error && <p className="mt-3 text-xs text-rose-200">{profileQuery.error.status === 404 ? "There is no supporting data for your selected location at the moment. ERIP currently provides risk data for Akure South." : profileQuery.error.message}</p>}
            {profileQuery.data && <><p className="mt-3 text-sm font-semibold text-amber-200"><MethodologyTooltip>{number(profileQuery.data.susceptibility.value, 3)} · {profileQuery.data.susceptibility.relative_class}</MethodologyTooltip></p><div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-neutral-400"><span>Slope</span><span className="text-right">{number(profileQuery.data.evidence.slope_degrees)}°</span><span>Upstream cells</span><span className="text-right">{number(profileQuery.data.evidence.flow_accumulation_upstream_cells, 0)}</span><span>Built-up fraction</span><span className="text-right">{number(profileQuery.data.evidence.built_up_fraction * 100, 1)}%</span><span>WorldPop 2020 count</span><span className="text-right">{number(profileQuery.data.evidence.worldpop_2020_estimated_count_per_100m_cell, 1)}</span><span>OSM footprints touching cell</span><span className="text-right">{number(profileQuery.data.evidence.osm_building_footprints_touching_cell, 0)}</span><span>CHIRPS mean annual</span><span className="text-right">{number(profileQuery.data.evidence.chirps_mean_annual_rainfall_1991_2020_mm, 0)} mm</span></div><p className="mt-3 border-t border-white/[0.06] pt-3 text-[10px] leading-4 text-neutral-600">{profileQuery.data.interpretation}</p></>}
          </div>}
          <div className="absolute bottom-1 right-2 z-10 text-[10px] text-neutral-500">© MapTiler © OpenStreetMap contributors</div>
        </div>
      </div>
    </section>
  );
}

