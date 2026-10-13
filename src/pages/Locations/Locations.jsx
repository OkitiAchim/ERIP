import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowUpRight, Layers3, MapPin, Search } from "lucide-react";
import { Link } from "react-router-dom";
import MethodologyTooltip from "@/components/MethodologyTooltip";
import { getBoundary, getLayerCatalog } from "@/services/eripApi";

function coordinate(value) {
  return Number.isFinite(value) ? value.toFixed(5) : "—";
}

function boundaryOutline(boundary) {
  const geometry = boundary?.features?.find((feature) => feature.geometry)?.geometry || boundary?.geometry;
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) return null;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const rings = polygons.flatMap((polygon) => polygon.slice(0, 1)).filter((ring) => ring.length > 2);
  const points = rings.flat();
  if (!points.length) return null;
  const longitudes = points.map(([lng]) => lng);
  const latitudes = points.map(([, lat]) => lat);
  const minLng = Math.min(...longitudes);
  const maxLng = Math.max(...longitudes);
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);
  const width = 320;
  const height = 180;
  const padding = 16;
  const scale = Math.min((width - 2 * padding) / (maxLng - minLng), (height - 2 * padding) / (maxLat - minLat));
  const offsetX = (width - (maxLng - minLng) * scale) / 2;
  const offsetY = (height - (maxLat - minLat) * scale) / 2;
  return rings.map((ring) => ring.map(([lng, lat], index) => {
    const x = offsetX + (lng - minLng) * scale;
    const y = height - offsetY - (lat - minLat) * scale;
    return `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ") + " Z").join(" ");
}

export default function Locations() {
  const catalogQuery = useQuery({ queryKey: ["erip-layer-catalog"], queryFn: getLayerCatalog, staleTime: 60_000, retry: 1 });
  const boundaryQuery = useQuery({ queryKey: ["erip-study-boundary"], queryFn: getBoundary, staleTime: 60_000, retry: 1, enabled: Boolean(catalogQuery.data) });
  const catalog = catalogQuery.data;
  const bounds = catalog?.aoi_bounds_wgs84;
  const outline = boundaryOutline(boundaryQuery.data);

  return (
    <section className="mx-auto max-w-5xl space-y-8">
      <div>
        <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-neutral-600">Coverage directory</p>
        <h1 className="text-2xl font-semibold text-white">Locations</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">Browse places with processed ERIP evidence. Location search can navigate elsewhere, but a point profile is available only within the supported analysis coverage.</p>
      </div>

      {catalogQuery.isLoading && <p className="text-sm text-neutral-500">Loading supported study areas…</p>}
      {catalogQuery.isError && <div className="flex max-w-2xl gap-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.04] p-4 text-sm text-amber-100"><AlertCircle className="size-4 shrink-0" /><span>The study-area catalog is unavailable. Start the ERIP API to load its current coverage and layer count.</span></div>}

      {catalog && <>
        <div className="flex flex-wrap gap-3 text-xs text-neutral-500">
          <span className="inline-flex items-center gap-2 rounded-lg border border-white/[0.07] px-3 py-2"><MapPin className="size-3.5 text-amber-200" />{catalog.study_area}</span>
          <span className="inline-flex items-center gap-2 rounded-lg border border-white/[0.07] px-3 py-2"><Layers3 className="size-3.5 text-sky-200" />{catalog.layers?.length || 0} available map layers</span>
          <span className="rounded-lg border border-white/[0.07] px-3 py-2">1 supported study area</span>
        </div>

        <article className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
          <div className="border-b border-white/[0.07] p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><p className="text-[10px] uppercase tracking-wider text-neutral-600">Currently supported</p><h2 className="mt-2 text-xl font-semibold text-white">{catalog.study_area}</h2><p className="mt-1 text-sm text-neutral-500">Ondo State, Nigeria</p></div>
              <span className="rounded-lg border border-emerald-300/15 bg-emerald-300/[0.04] px-3 py-2 text-[10px] uppercase tracking-wider text-emerald-200">Analysis available</span>
            </div>
            <p className="mt-4 max-w-3xl text-sm leading-6 text-neutral-400">This is ERIP’s current area of analysis. The available products include a <MethodologyTooltip>relative flood-susceptibility screening index</MethodologyTooltip> and separate terrain, drainage, land-cover, population, rainfall, and mapped-building layers. The susceptibility index is <MethodologyTooltip>unvalidated</MethodologyTooltip>.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/map" className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition hover:bg-neutral-200">Open this area in the map <ArrowUpRight className="size-4" /></Link>
              <Link to="/data-sources" className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] px-4 py-2.5 text-sm text-neutral-300 transition hover:bg-white/[0.05]"><Layers3 className="size-4" />View its data</Link>
            </div>
          </div>

          <div className="grid gap-6 p-5 sm:grid-cols-2 sm:p-6">
            <div>
              <h3 className="text-xs font-medium text-neutral-300">Boundary extent</h3>
              <p className="mt-1 text-[11px] leading-5 text-neutral-600">Geographic bounding coordinates (WGS 84). The official boundary shape is available in the map.</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-white/[0.06] p-3"><dt className="text-[10px] text-neutral-600">West</dt><dd className="mt-1 text-neutral-300">{coordinate(bounds?.[0])}°</dd></div>
                <div className="rounded-lg border border-white/[0.06] p-3"><dt className="text-[10px] text-neutral-600">South</dt><dd className="mt-1 text-neutral-300">{coordinate(bounds?.[1])}°</dd></div>
                <div className="rounded-lg border border-white/[0.06] p-3"><dt className="text-[10px] text-neutral-600">East</dt><dd className="mt-1 text-neutral-300">{coordinate(bounds?.[2])}°</dd></div>
                <div className="rounded-lg border border-white/[0.06] p-3"><dt className="text-[10px] text-neutral-600">North</dt><dd className="mt-1 text-neutral-300">{coordinate(bounds?.[3])}°</dd></div>
              </dl>
            </div>
            <div>
              <h3 className="text-xs font-medium text-neutral-300">Official study boundary</h3>
              <div className="map-grid relative mt-3 grid min-h-44 place-items-center overflow-hidden rounded-xl border border-white/[0.06] bg-[#090909]">
                {outline ? <svg viewBox="0 0 320 180" role="img" aria-label={`Official ${catalog.study_area} boundary outline`} className="h-44 w-full p-3"><path d={outline} fill="rgba(251,191,36,0.12)" fillRule="evenodd" stroke="#fcd34d" strokeWidth="1.4" vectorEffect="non-scaling-stroke" /></svg> : <p className="px-4 text-center text-xs text-neutral-500">{boundaryQuery.isLoading ? "Loading official boundary…" : "Boundary outline unavailable; use the interactive map."}</p>}
                <span className="absolute bottom-2 right-3 text-[9px] text-neutral-600">Akure South boundary · GeoJSON</span>
              </div>
            </div>
          </div>
        </article>

        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-xl border border-amber-300/10 bg-amber-300/[0.025] p-5"><p className="text-[10px] uppercase tracking-wider text-amber-200/70">Outside current coverage</p><h3 className="mt-2 text-sm font-medium text-neutral-200">Akure North is not included</h3><p className="mt-2 text-xs leading-5 text-neutral-500">The current boundary and processed analysis cover Akure South only. Akure North needs a confirmed boundary, complete input coverage, and a separate preparation run before ERIP can provide supporting location profiles there.</p></article>
          <article className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-5"><p className="text-[10px] uppercase tracking-wider text-neutral-600">Search behavior</p><h3 className="mt-2 text-sm font-medium text-neutral-200">Search can navigate beyond the study area</h3><p className="mt-2 text-xs leading-5 text-neutral-500">Use the map’s location search to move to another place. ERIP will show a notice when there is no supporting data for the selected location; this does not mean that the place has been assessed.</p><Link to="/map" className="mt-3 inline-flex items-center gap-1.5 text-xs text-sky-300 hover:text-sky-200"><Search className="size-3.5" />Search from the map</Link></article>
        </div>
      </>}
    </section>
  );
}
