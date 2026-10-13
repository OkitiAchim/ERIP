import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Database, Layers3 } from "lucide-react";
import { getLayerCatalog } from "@/services/eripApi";
import MethodologyTooltip from "@/components/MethodologyTooltip";

export default function DataSources() {
  const query = useQuery({ queryKey: ["erip-layer-catalog"], queryFn: getLayerCatalog, staleTime: 60_000, retry: 1 });
  const layers = query.data?.layers || [];
  const unavailable = query.data?.not_available || [];
  return (
    <section className="space-y-6">
      <div><p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-neutral-600">Provenance and coverage</p><h1 className="text-2xl font-semibold">Data Sources</h1><p className="mt-2 max-w-2xl text-sm text-neutral-500">Source dates, native and display resolution, methods, and known limitations for the Akure South layers.</p></div>
      {query.isLoading && <p className="text-sm text-neutral-500">Loading the local source catalog…</p>}
      {query.isError && <div className="flex gap-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.04] p-4 text-sm text-amber-100"><AlertCircle className="size-4 shrink-0" /><span>Start the ERIP local API to load the generated layer and source catalog.</span></div>}
      {query.data && <>
        <div className="flex flex-wrap gap-3 text-xs text-neutral-500"><span className="inline-flex items-center gap-2 rounded-lg border border-white/[0.07] px-3 py-2"><Database className="size-3.5" />{query.data.study_area}</span><span className="inline-flex items-center gap-2 rounded-lg border border-amber-300/15 px-3 py-2 text-amber-200"><Layers3 className="size-3.5" /><MethodologyTooltip>{query.data.method_status}</MethodologyTooltip></span></div>
        <div className="grid gap-3 md:grid-cols-2">{layers.map((layer) => <article key={layer.id} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
          <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] uppercase tracking-wider text-neutral-600">{layer.domain}</p><h2 className="mt-1 text-sm font-medium text-neutral-200">{layer.title}</h2></div><span className="rounded-md border border-emerald-300/15 px-2 py-1 text-[9px] uppercase tracking-wider text-emerald-200">Available</span></div>
          <dl className="mt-4 grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-[11px]"><dt className="text-neutral-600">Source</dt><dd className="text-neutral-400">{layer.source}</dd><dt className="text-neutral-600">Source date</dt><dd className="text-neutral-400">{layer.source_date}</dd><dt className="text-neutral-600">Native scale</dt><dd className="text-neutral-400">{layer.native_resolution}</dd><dt className="text-neutral-600">Layer scale</dt><dd className="text-neutral-400">{layer.analysis_resolution}</dd><dt className="text-neutral-600">Units</dt><dd className="text-neutral-400">{layer.units}</dd><dt className="text-neutral-600">Method</dt><dd className="text-neutral-400">{layer.method}</dd></dl>
          {layer.weighting && <p className="mt-3 text-[10px] text-amber-200">Weight: {typeof layer.weighting === "string" ? layer.weighting : `${Math.round(layer.weighting.flow_accumulation * 100)}% flow accumulation, ${Math.round(layer.weighting.inverse_slope * 100)}% inverse slope, ${Math.round(layer.weighting.built_up_fraction * 100)}% built-up fraction`}</p>}
          {layer.license_note && <p className="mt-2 text-[10px] text-neutral-500">License / attribution: {layer.license_note}</p>}
          {layer.source_links?.length > 0 && <div className="mt-2 flex flex-wrap gap-3">{layer.source_links.map((link) => <a key={link} href={link} target="_blank" rel="noreferrer" className="text-[10px] text-sky-300 hover:text-sky-200">Source reference</a>)}</div>}
          <p className="mt-3 border-t border-white/[0.06] pt-3 text-[10px] leading-4 text-neutral-600">{layer.id === "susceptibility" ? <MethodologyTooltip>{layer.caveat}</MethodologyTooltip> : layer.caveat}</p>
        </article>)}</div>
        {unavailable.length > 0 && <div><h2 className="mb-3 text-sm font-medium text-neutral-300">Evidence gaps</h2><div className="grid gap-3 md:grid-cols-2">{unavailable.map((item) => <article key={item.id} className="rounded-xl border border-white/[0.06] p-4"><div className="flex flex-wrap items-start justify-between gap-2"><p className="text-sm text-neutral-300">{item.title}</p>{item.status && <span className="rounded-md border border-amber-300/15 px-2 py-1 text-[9px] uppercase tracking-wider text-amber-200">{item.status}</span>}</div><p className="mt-2 text-xs leading-5 text-neutral-600">{item.reason}</p>{item.source_url && <a href={item.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-[10px] text-sky-300 hover:text-sky-200">Selected/source reference</a>}</article>)}</div></div>}
        {query.data.vector_sources?.length > 0 && <div><h2 className="mb-3 text-sm font-medium text-neutral-300">Vector source inventory</h2><div className="grid gap-3 md:grid-cols-2">{query.data.vector_sources.map((source) => <article key={source.id} className="rounded-xl border border-white/[0.06] p-4"><p className="text-sm text-neutral-300">{source.title}</p><p className="mt-2 text-[11px] text-neutral-500">{source.format} · {source.crs} · {Math.round(source.bytes / 1024)} KB</p><p className="mt-1 text-[11px] text-neutral-500">Date: {source.source_date}</p><p className="mt-1 text-[11px] text-neutral-500">License: {source.license}</p><p className="mt-2 text-[10px] leading-4 text-neutral-600">{source.status || (source.features_processed ? `${source.features_processed.toLocaleString()} footprints included in the building exposure layer.` : source.available_via ? `Served by ${source.available_via}` : source.used_in ? `Used in ${source.used_in}` : "Inventoried source file.")}</p></article>)}</div></div>}
      </>}
    </section>
  );
}
