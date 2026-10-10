import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ChevronDown, Layers3, MapPin, SlidersHorizontal } from "lucide-react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { apiUrl, getLayerCatalog, getLocationProfile } from "@/services/eripApi";

const number = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : "—";

export default function RiskMap() {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [activeLayers, setActiveLayers] = useState(["susceptibility"]);
  const [selectedPoint, setSelectedPoint] = useState(null);
  const catalogQuery = useQuery({ queryKey: ["erip-layer-catalog"], queryFn: getLayerCatalog, staleTime: 60_000, retry: 1 });
  const profileQuery = useQuery({
    queryKey: ["erip-location-profile", selectedPoint?.lng, selectedPoint?.lat],
    queryFn: () => getLocationProfile(selectedPoint.lng, selectedPoint.lat),
    enabled: Boolean(selectedPoint),
    retry: false,
  });

  useEffect(() => {
    if (!mapContainer.current || map.current) return undefined;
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
    instance.once("load", () => {
      instance.addSource("akure-south-boundary", { type: "geojson", data: apiUrl("/api/boundary") });
      instance.addLayer({ id: "akure-south-fill", type: "fill", source: "akure-south-boundary", paint: { "fill-color": "#f8fafc", "fill-opacity": 0.025 } });
      instance.addLayer({ id: "akure-south-outline", type: "line", source: "akure-south-boundary", paint: { "line-color": "#e5e7eb", "line-width": 1.5, "line-opacity": 0.85 } });
      setMapReady(true);
      instance.resize();
    });
    instance.on("error", (event) => { if (event?.error?.message) setMapError(event.error.message); });
    instance.on("click", (event) => {
      const point = { lng: Number(event.lngLat.lng.toFixed(5)), lat: Number(event.lngLat.lat.toFixed(5)) };
      setSelectedPoint(point);
      marker.current?.remove();
      marker.current = new maplibregl.Marker({ color: "#f43f5e" }).setLngLat([point.lng, point.lat]).addTo(instance);
    });
    const resizeObserver = new ResizeObserver(() => instance.resize());
    resizeObserver.observe(mapContainer.current);
    return () => {
      resizeObserver.disconnect(); marker.current?.remove(); instance.remove(); map.current = null; setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!mapReady || !instance || !catalogQuery.data) return;
    for (const layer of catalogQuery.data.layers.filter((item) => item.available && item.image_url)) {
      const sourceId = `erip-image-${layer.id}`;
      const layerId = `erip-layer-${layer.id}`;
      if (!instance.getSource(sourceId)) instance.addSource(sourceId, { type: "image", url: apiUrl(layer.image_url), coordinates: layer.image_bounds });
      if (!instance.getLayer(layerId)) {
        instance.addLayer({ id: layerId, type: "raster", source: sourceId, paint: { "raster-opacity": 0.78, "raster-resampling": "nearest" }, layout: { visibility: "none" } }, "akure-south-outline");
      }
      instance.setLayoutProperty(layerId, "visibility", activeLayers.includes(layer.id) ? "visible" : "none");
    }
  }, [activeLayers, catalogQuery.data, mapReady]);

  const availableLayers = catalogQuery.data?.layers || [];
  const toggleLayer = (id) => setActiveLayers((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);

  return (
    <section className="flex min-h-[calc(100vh-8rem)] flex-col gap-4">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-neutral-600">Spatial intelligence</p><h1 className="text-2xl font-semibold tracking-tight text-white">Risk Map</h1><p className="mt-1.5 max-w-xl text-sm text-neutral-500">Explore Akure South screening layers and click a location for its supporting data.</p></div>
        <div className="flex items-center gap-2"><div className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 text-xs text-neutral-300"><MapPin className="size-3.5" /> Akure South <ChevronDown className="size-3.5 text-neutral-600" /></div><span className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[10px] uppercase tracking-wide text-amber-200">Unvalidated screening</span><button type="button" className="grid size-9 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.02] text-neutral-500" aria-label="Map settings"><SlidersHorizontal className="size-4" /></button></div>
      </div>

      <div className="grid h-[calc(100vh-12rem)] min-h-[520px] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#090909] lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="overflow-y-auto border-b border-white/[0.07] p-4 lg:border-b-0 lg:border-r">
          <div className="flex items-center gap-2"><Layers3 className="size-4 text-neutral-400" /><h2 className="text-xs font-medium text-neutral-200">Available layers</h2></div>
          {catalogQuery.isLoading && <p className="mt-4 text-xs text-neutral-500">Loading the local layer catalog…</p>}
          {catalogQuery.isError && <div className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-xs text-rose-200"><AlertCircle className="mb-2 size-4" />Start the ERIP local API to load data layers.</div>}
          <div className="mt-4 space-y-1">{availableLayers.map((layer) => <label key={layer.id} className="flex cursor-pointer gap-3 rounded-lg p-3 transition hover:bg-white/[0.04]"><input type="checkbox" className="mt-0.5 size-3.5 accent-amber-300" checked={activeLayers.includes(layer.id)} onChange={() => toggleLayer(layer.id)} /><span className="min-w-0"><span className="block text-xs font-medium text-neutral-200">{layer.title}</span><span className="mt-1 block text-[10px] leading-4 text-neutral-500">{layer.units}</span><span className="mt-1 block text-[10px] leading-4 text-neutral-600">{layer.source_date} · {layer.analysis_resolution}</span></span></label>)}</div>
          {catalogQuery.data?.not_available?.length > 0 && <div className="mt-4 border-t border-white/[0.06] pt-3"><p className="text-[10px] uppercase tracking-wider text-neutral-600">Data gaps</p>{catalogQuery.data.not_available.map((item) => <p key={item.id} className="mt-2 text-[10px] leading-4 text-neutral-600">{item.title}: {item.reason}</p>)}</div>}
          <div className="my-4 border-t border-white/[0.06]" /><p className="text-[10px] uppercase tracking-wider text-neutral-600">Legend</p>
          {availableLayers.filter((layer) => activeLayers.includes(layer.id)).map((layer) => <div key={layer.id} className="mt-2 space-y-1 text-[10px] text-neutral-400"><p className="text-neutral-300">{layer.title}</p>{(layer.legend || []).map((entry) => <div key={entry.label} className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ backgroundColor: entry.color }} />{entry.label}</div>)}</div>)}
          <p className="mt-4 text-[10px] leading-4 text-neutral-600">Monthly rainfall is shown at its native ~5 km grid. The susceptibility layer is relative and has not been validated with flood-event observations.</p>
          {catalogQuery.data?.weight_sensitivity && <p className="mt-2 text-[10px] leading-4 text-neutral-600">Upper-tertile overlap in the weight sensitivity runs: {catalogQuery.data.weight_sensitivity.upper_tertile_jaccard_min.toFixed(2)}–{catalogQuery.data.weight_sensitivity.upper_tertile_jaccard_max.toFixed(2)}.</p>}
        </aside>

        <div className="relative h-full min-h-[520px] overflow-hidden"><div ref={mapContainer} className="absolute inset-0 h-full w-full" />
          {mapError && <div className="absolute left-4 top-4 z-10 max-w-sm rounded-lg border border-amber-300/20 bg-[#111]/95 p-3 text-xs text-amber-100">{mapError}</div>}
          {profileQuery.isFetching && <div className="absolute left-4 top-4 z-10 rounded-lg bg-[#090909]/90 px-3 py-2 text-xs text-neutral-300">Reading location evidence…</div>}
          {selectedPoint && (profileQuery.data || profileQuery.error) && <div className="absolute bottom-4 left-4 z-10 max-h-[55%] w-[min(340px,calc(100%-2rem))] overflow-y-auto rounded-xl border border-white/10 bg-[#090909]/95 p-4 shadow-2xl backdrop-blur">
            <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] uppercase tracking-wider text-neutral-600">Location profile</p><p className="mt-1 text-xs text-neutral-300">{selectedPoint.lat}, {selectedPoint.lng}</p></div><button type="button" onClick={() => { setSelectedPoint(null); marker.current?.remove(); }} className="text-xs text-neutral-500 hover:text-white">Close</button></div>
            {profileQuery.error && <p className="mt-3 text-xs text-rose-200">{profileQuery.error.message}</p>}
            {profileQuery.data && <><p className="mt-3 text-sm font-semibold text-amber-200">{number(profileQuery.data.susceptibility.value, 3)} · {profileQuery.data.susceptibility.relative_class}</p><div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-neutral-400"><span>Slope</span><span className="text-right">{number(profileQuery.data.evidence.slope_degrees)}°</span><span>Upstream cells</span><span className="text-right">{number(profileQuery.data.evidence.flow_accumulation_upstream_cells, 0)}</span><span>Built-up fraction</span><span className="text-right">{number(profileQuery.data.evidence.built_up_fraction * 100, 1)}%</span><span>WorldPop 2020 count</span><span className="text-right">{number(profileQuery.data.evidence.worldpop_2020_estimated_count_per_100m_cell, 1)}</span><span>OSM footprints touching cell</span><span className="text-right">{number(profileQuery.data.evidence.osm_building_footprints_touching_cell, 0)}</span><span>CHIRPS mean annual</span><span className="text-right">{number(profileQuery.data.evidence.chirps_mean_annual_rainfall_1991_2020_mm, 0)} mm</span></div><p className="mt-3 border-t border-white/[0.06] pt-3 text-[10px] leading-4 text-neutral-600">{profileQuery.data.interpretation}</p></>}
          </div>}
          <div className="absolute bottom-1 right-2 z-10 text-[10px] text-neutral-500">© MapTiler © OpenStreetMap contributors</div>
        </div>
      </div>
    </section>
  );
}
