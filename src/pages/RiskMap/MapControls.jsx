import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ChartNoAxesCombined, ChevronDown, Info, Layers3, ListFilter, SlidersHorizontal, X } from "lucide-react";

const controls = [
  { id: "layers", label: "Layers", icon: Layers3 },
  { id: "legend", label: "Legend", icon: ListFilter },
  { id: "settings", label: "Map settings", icon: SlidersHorizontal },
];

export default function MapControls({ catalogQuery, activeLayers, toggleLayer, showBoundary, setShowBoundary, focusLocation }) {
  const [open, setOpen] = useState(null);
  const root = useRef(null);
  const buttons = useRef({});
  const panel = useRef(null);
  const layers = catalogQuery.data?.layers || [];
  const selected = layers.filter((layer) => activeLayers.includes(layer.id));
  const close = () => {
    buttons.current[open]?.focus();
    setOpen(null);
  };

  useEffect(() => {
    if (!open) return undefined;
    panel.current?.focus();
    const onPointerDown = (event) => {
      if (!root.current?.contains(event.target)) setOpen(null);
    };
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      buttons.current[open]?.focus();
      setOpen(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative z-30 flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#090909] px-3 sm:px-5">
      <div className="flex items-center gap-1" aria-label="Map tools">
        {controls.map(({ id, label, icon: Icon }) => (
          <button key={id} ref={(element) => { buttons.current[id] = element; }} type="button" aria-expanded={open === id} aria-controls={`map-tool-${id}`} onClick={() => setOpen((current) => current === id ? null : id)} title={label} className={`flex min-h-10 items-center gap-2 rounded-md px-2.5 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 ${open === id ? "bg-white/[0.09] text-white" : "text-neutral-400 hover:bg-white/[0.05] hover:text-white"}`}>
            <Icon className={`size-4 ${open === id ? "text-amber-200" : ""}`} />
            <span className="hidden sm:inline">{label}</span><span className="sr-only sm:hidden">{label}</span>
            {id === "layers" && <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-neutral-300">{selected.length}</span>}
            <ChevronDown className={`size-3 transition-transform ${open === id ? "rotate-180" : ""}`} />
          </button>
        ))}
      </div>
      <Link to="/analytics" className="flex min-h-10 shrink-0 items-center gap-2 rounded-md px-2 text-xs text-neutral-400 transition hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"><ChartNoAxesCombined className="size-4" /><span>Analytics</span></Link>
      {open && (
        <div ref={panel} id={`map-tool-${open}`} tabIndex={-1} role="region" aria-label={controls.find((item) => item.id === open).label} onBlur={(event) => { if (!root.current?.contains(event.relatedTarget)) setOpen(null); }} className="absolute left-3 top-full mt-2 flex max-h-[min(65dvh,560px)] w-[min(360px,calc(100%-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#101010]/[0.98] shadow-2xl backdrop-blur-xl focus:outline-none sm:left-5">
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-3 pt-4">
            <h2 className="text-sm font-medium text-white">{controls.find((item) => item.id === open).label}</h2>
            <button type="button" onClick={close} aria-label={`Close ${open}`} className="grid size-8 place-items-center rounded-md text-neutral-400 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"><X className="size-4" /></button>
          </div>
          <div className="map-tool-scrollbar min-h-0 overflow-y-auto overscroll-contain rounded-b-2xl px-4 pb-4">
          {open !== "settings" && catalogQuery.isLoading && <p className="py-3 text-xs text-neutral-400">Loading the dataset catalog…</p>}
          {open !== "settings" && catalogQuery.isError && <div role="alert" className="space-y-3 text-xs leading-5 text-amber-100"><AlertCircle className="size-4" /><p>The layer catalog is unavailable. Check the ERIP API connection.</p><button type="button" onClick={() => catalogQuery.refetch()} className="rounded-md border border-white/10 px-3 py-2 hover:bg-white/5">Retry catalog</button></div>}
          {open === "layers" && <>
            <p className="mb-2 text-xs leading-5 text-neutral-500">Toggle datasets to compare mapped conditions.</p>
            {layers.map((layer) => <label key={layer.id} className={`flex min-h-14 gap-3 rounded-lg p-2.5 ${layer.available === false ? "opacity-50" : "cursor-pointer hover:bg-white/[0.04]"}`}>
              <input type="checkbox" disabled={layer.available === false} checked={activeLayers.includes(layer.id)} onChange={() => toggleLayer(layer.id)} className="mt-1 size-4 shrink-0 accent-amber-300" />
              <span><span className="block text-xs font-medium text-neutral-200">{layer.title}</span><span className="mt-1 block text-[11px] leading-4 text-neutral-500">{layer.units}</span><span className="mt-1 block text-[10px] leading-4 text-neutral-500">{layer.source_date} · {layer.analysis_resolution}</span></span>
            </label>)}
            {!catalogQuery.isLoading && !catalogQuery.isError && layers.length === 0 && <p className="py-3 text-xs text-neutral-400">No datasets are available in this catalog.</p>}
            {catalogQuery.data?.not_available?.length > 0 && <details className="group mt-3 border-t border-white/[0.07] pt-2">
              <summary aria-label="Data gaps and unavailable layers" title="Data gaps and unavailable layers" className="ml-auto flex size-9 cursor-pointer list-none items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 group-open:bg-white/[0.06] group-open:text-amber-200 [&::-webkit-details-marker]:hidden">
                <Info aria-hidden="true" className="size-4" />
                <span className="sr-only">Data gaps and unavailable layers</span>
              </summary>
              <div className="mt-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
                <p className="text-[10px] uppercase tracking-wider text-neutral-500">Data gaps</p>
                {catalogQuery.data.not_available.map((item) => <p key={item.id} className="mt-2 text-[11px] leading-5 text-neutral-400">{item.title}: {item.reason}</p>)}
              </div>
            </details>}
          </>}
          {open === "legend" && <>
            {selected.length === 0 && !catalogQuery.isLoading && !catalogQuery.isError && <p className="text-xs leading-5 text-neutral-400">Select a layer to see its legend and interpretation.</p>}
            {selected.map((layer) => <div key={layer.id} className="mb-4 border-b border-white/[0.07] pb-4 last:mb-0 last:border-0 last:pb-0">
              <h3 className="text-xs font-medium text-neutral-200">{layer.title}</h3>
              <p className="mt-1 text-[10px] text-neutral-500">{layer.units}</p>
              {layer.id === "rainfall" ? <><div role="img" aria-label="Mean annual rainfall increases from saturated cyan to pale blue" className="mt-3 h-2 rounded-full bg-gradient-to-r from-[#00e5ff] via-[#38bdf8] to-[#f0f9ff]" /><div className="mt-1 flex justify-between text-[10px] text-neutral-400"><span>Lower annual mean</span><span>Higher annual mean</span></div></> : <div className="mt-3 space-y-2">{(layer.legend || []).map((entry) => <div key={entry.label} className="flex items-center gap-2 text-[11px] text-neutral-300"><span className="size-2.5 rounded-full" style={{ backgroundColor: entry.color }} />{entry.label}</div>)}</div>}
              <p className="mt-3 text-[11px] leading-5 text-neutral-400">{layer.caveat}</p>
            </div>)}
          </>}
          {open === "settings" && <>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-xs text-neutral-300"><input type="checkbox" checked={showBoundary} onChange={(event) => setShowBoundary(event.target.checked)} className="size-4 accent-amber-300" />Show Akure South boundary</label>
            <button type="button" onClick={() => { focusLocation(null); close(); }} className="mt-2 min-h-10 w-full rounded-lg border border-white/10 px-3 text-left text-xs text-neutral-300 hover:bg-white/[0.06]">Recenter study area</button>
            <p className="mt-3 text-[11px] leading-5 text-neutral-500">Click the map to inspect the evidence at a location. Source dates and resolutions vary by dataset.</p>
          </>}
          </div>
        </div>
      )}
    </div>
  );
}
