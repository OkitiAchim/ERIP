import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowUpRight, ChartNoAxesCombined, Check, Database, Info, Map, RefreshCw } from "lucide-react";
import { getAnalytics } from "@/services/eripApi";

const colors = { susceptibility: "#facc15", drainage: "#60a5fa", slope: "#fb923c", "built-up": "#fdba74", population: "#c4b5fd", rainfall: "#67e8f9", buildings: "#fda4af" };
const format = (value, digits = 1) => Number.isFinite(value) ? new Intl.NumberFormat("en", { maximumFractionDigits: digits }).format(value) : "—";
const percent = (value) => `${format(value)}%`;

function interpretation(layer) {
  const s = layer.statistics;
  const facts = {
    susceptibility: `The median screening index is ${format(s.median, 3)} across ${format(s.valid_cells, 0)} valid cells. Higher values indicate higher relative susceptibility within this study area.`,
    drainage: `The median drainage rank is ${format(s.median, 3)}. This describes the relative concentration of upstream drainage within Akure South.`,
    slope: `The median terrain slope is ${format(s.median)}°. The 95th percentile is ${format(s.p95)}°; about 95% of valid cell values are at or below it.`,
    "built-up": `The mean built-up fraction is ${percent(s.mean * 100)} across valid cells. ${format(s.nonzero_cells, 0)} cells contain some land classified as built-up.`,
    population: `The available WorldPop 2020 cells contain approximately ${format(s.sum, 0)} modeled people. Valid population values cover ${percent(s.coverage_percent)} of study-area grid cells, so this is a partial-coverage estimate. The median is ${format(s.median)} estimated people per valid cell.`,
    rainfall: `Historical mean annual rainfall ranges from ${format(s.min, 0)} to ${format(s.max, 0)} mm/year across ${format(s.valid_cells, 0)} valid native CHIRPS cells. This is spatial variation in 1991–2020 averages.`,
    buildings: `${format(s.nonzero_cells, 0)} of ${format(s.valid_cells, 0)} valid cells touch at least one mapped OSM footprint. The maximum is ${format(s.max, 0)} footprint touches in a cell.`,
  };
  const limits = {
    susceptibility: "The index cannot establish flood probability, depth, timing, or observed inundation. Its weights are provisional and it has no independent flood-event validation.",
    drainage: "Drainage rank is not river discharge or drain capacity. This dataset cannot establish whether local culverts are blocked or whether a location will flood.",
    slope: "Terrain slope alone cannot establish flood depth, drainage performance, soil infiltration, or the safety of a building site.",
    "built-up": "WorldCover 2021 is a land-cover classification. It does not measure current imperviousness, drainage condition, actual runoff, or flood damage.",
    population: "Missing population cells are unknown, not zero. This is a modeled 2020 estimate, not a current census or a count of flood victims. Overlap with a relative screening class does not establish how many people will be flooded.",
    rainfall: "These averages cannot reveal a recent storm, seasonal variability, a year-by-year trend, or a future forecast. The native ~5 km grid cannot support street-level rainfall differences.",
    buildings: "Footprints crossing cell boundaries are counted in every touched cell, so cell counts must not be summed as unique buildings. Unmapped buildings and the unknown extraction date limit completeness.",
  };
  return { fact: facts[layer.id] || `This dataset contains ${format(s.valid_cells, 0)} valid cells within the study boundary.`, limit: limits[layer.id] || layer.caveat };
}

function Card({ title, children, className = "" }) {
  return <section className={`rounded-xl border border-white/[0.08] bg-white/[0.015] p-4 sm:p-5 ${className}`}><h2 className="text-sm font-medium text-neutral-200">{title}</h2>{children}</section>;
}

function Distribution({ layer }) {
  const bins = layer.statistics.histogram;
  const max = Math.max(10, Math.ceil(Math.max(...bins.map((bin) => bin.percent)) / 10) * 10);
  const left = 48, top = 16, width = 624, height = 168;
  const step = width / bins.length;
  return <>
    <div className="mt-5 flex items-center gap-2 text-[11px] text-neutral-400"><span className="size-2 rounded-full" style={{ backgroundColor: colors[layer.id] || "#67e8f9" }} />Share of valid raster cells (%)</div>
    <svg viewBox="0 0 704 236" role="img" aria-label={`${layer.title}: distribution of cell values; horizontal axis ${layer.units}; vertical axis share of valid cells in percent. Exact counts are available in the data table below.`} className="mt-2 w-full">
      {[0, 0.5, 1].map((ratio) => <g key={ratio}><line x1={left} x2={left + width} y1={top + height * (1 - ratio)} y2={top + height * (1 - ratio)} stroke="#ffffff" strokeOpacity="0.08" /><text x={left - 9} y={top + height * (1 - ratio) + 4} textAnchor="end" fill="#a3a3a3" fontSize="11">{format(max * ratio, 0)}%</text></g>)}
      {bins.map((bin, index) => {
        const barHeight = bin.percent / max * height;
        return <rect key={index} x={left + index * step + 3} y={top + height - barHeight} width={step - 6} height={barHeight} rx="3" fill={colors[layer.id] || "#67e8f9"} opacity="0.8"><title>{format(bin.lower, 3)}–{format(bin.upper, 3)} {layer.units}: {format(bin.count, 0)} cells ({percent(bin.percent)})</title></rect>;
      })}
      <text x={left} y="207" fill="#a3a3a3" fontSize="11">{format(bins[0].lower, 3)}</text>
      <text x={left + width} y="207" fill="#a3a3a3" fontSize="11" textAnchor="end">{format(bins[bins.length - 1].upper, 3)}</text>
      <text x={left + width / 2} y="228" fill="#a3a3a3" fontSize="11" textAnchor="middle">{layer.units}</text>
    </svg>
    <p className="text-[11px] leading-5 text-neutral-500">12 equal-width bins · zero values included · NoData excluded. Percentages describe cells, not people or flood probability.{layer.id === "rainfall" && " Each cell is on the native CHIRPS grid; this is not a time series."}</p>
    <details className="mt-4 border-t border-white/[0.07] pt-3">
      <summary className="cursor-pointer text-xs text-neutral-400 hover:text-white">View chart data</summary>
      <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-[11px] text-neutral-400"><caption className="sr-only">{layer.title} distribution in {layer.units}. Intervals include the lower edge and exclude the upper edge, except the final bin which includes both.</caption><thead><tr className="border-b border-white/10"><th scope="col" className="py-2 font-medium">Range ({layer.units})</th><th scope="col" className="py-2 text-right font-medium">Cells</th><th scope="col" className="py-2 text-right font-medium">Share</th></tr></thead><tbody>{bins.map((bin, index) => <tr key={index} className="border-b border-white/5"><th scope="row" className="py-2 font-normal">{format(bin.lower, 3)} ≤ x {index === bins.length - 1 ? "≤" : "<"} {format(bin.upper, 3)}</th><td className="py-2 text-right">{format(bin.count, 0)}</td><td className="py-2 text-right">{percent(bin.percent)}</td></tr>)}</tbody></table></div>
    </details>
  </>;
}

function Exposure({ data }) {
  const [metric, setMetric] = useState("cells");
  const classes = data.relative_classes;
  const hasPopulation = Number.isFinite(classes?.population_on_common_grid) && classes.population_on_common_grid > 0;
  const population = metric === "population" && hasPopulation;
  return <Card title="Screening classes & exposure">
    <p className="mt-2 text-xs leading-5 text-neutral-500">Relative classes use the catalog’s within-study-area tertile thresholds. They describe a ranking, not observed flood events.</p>
    {!classes ? <p className="mt-5 text-xs text-neutral-400">Class statistics are unavailable for the current rasters.</p> : <>
      {hasPopulation && classes.population_coverage_percent < 99.95 && <p className="mt-4 rounded-lg border border-amber-200/15 bg-amber-200/[0.035] p-3 text-[11px] leading-5 text-amber-100/90">Partial population coverage: {percent(classes.population_coverage_percent)} of susceptibility cells have population data. Population shares below refer only to this common valid grid; missing cells are not zero.</p>}
      <div className="mt-4 inline-flex gap-1 rounded-lg border border-white/10 p-1" role="group" aria-label="Exposure chart measure">
        {[{ id: "cells", label: "Grid cells" }, { id: "population", label: "Population · 2020" }].map((option) => <button key={option.id} type="button" aria-pressed={metric === option.id} disabled={option.id === "population" && !hasPopulation} onClick={() => setMetric(option.id)} className={`min-h-9 rounded-md px-3 text-[11px] transition disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 ${metric === option.id ? "bg-white/[0.09] text-white" : "text-neutral-400 hover:text-white"}`}>{option.label}</button>)}
      </div>
      <p className="mt-4 text-[10px] uppercase tracking-wider text-neutral-500">{population ? "Share of modeled people on the common valid grid" : "Share of valid susceptibility cells"}</p>
      <div className="mt-4 space-y-5">{classes.rows.map((row) => {
        const share = population ? row.population_percent : row.cell_percent;
        return <div key={row.label}><div className="mb-2 flex justify-between gap-2 text-xs"><span className="text-neutral-300">{row.label}</span><span className="text-neutral-400">{percent(share)} <span className="text-neutral-500">· {format(population ? row.population_estimate : row.cells, 0)} {population ? "est. people" : "cells"}</span></span></div><div role="img" aria-label={`${row.label}: ${percent(share)}`} className="h-2 w-full overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, share || 0))}%`, backgroundColor: row.color }} /></div></div>;
      })}</div>
      <p className="mt-5 text-[11px] leading-5 text-neutral-500">Thresholds: {format(classes.thresholds[0], 3)} / {format(classes.thresholds[1], 3)}. Ties can make class sizes unequal.{hasPopulation && ` Population overlap covers ${percent(classes.population_coverage_percent)} of valid susceptibility cells.`} Estimated people in the upper class are not an estimate of flood victims.</p>
    </>}
  </Card>;
}

function Method({ data }) {
  const weighting = data.datasets.find((layer) => layer.id === "susceptibility")?.weighting;
  const weights = weighting && typeof weighting === "object" ? Object.entries(weighting).filter(([, value]) => Number.isFinite(value)) : [];
  const names = { flow_accumulation: "Drainage concentration", inverse_slope: "Inverse terrain slope", built_up_fraction: "Built-up fraction" };
  const sensitivity = data.weight_sensitivity;
  return <Card title="What drives the screening index?">
    <p className="mt-2 text-xs leading-5 text-neutral-500">Provisional model weights from the source catalog. These are chosen contributions, not measured causes or predictive accuracy.</p>
    <div className="mt-5 space-y-4">{weights.map(([key, value]) => <div key={key}><div className="mb-2 flex justify-between text-xs text-neutral-400"><span>{names[key] || key.replaceAll("_", " ")}</span><span>{percent(value * 100)}</span></div><div className="h-2 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full bg-sky-300/75" style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} /></div></div>)}{weights.length === 0 && <p className="text-xs text-neutral-500">Numeric model weights are not available in this catalog.</p>}</div>
    {Number.isFinite(sensitivity?.upper_tertile_jaccard_min) && Number.isFinite(sensitivity?.upper_tertile_jaccard_max) && <div className="mt-5 border-t border-white/[0.07] pt-4"><p className="text-xs text-neutral-300">Upper-class overlap: {format(sensitivity.upper_tertile_jaccard_min, 2)}–{format(sensitivity.upper_tertile_jaccard_max, 2)}</p><p className="mt-2 text-[11px] leading-5 text-neutral-500">Jaccard overlap when {sensitivity.perturbation || "weights are varied"}. This tests sensitivity to weighting; it does not validate the map against real floods.</p></div>}
    <p className="mt-4 text-[11px] leading-5 text-neutral-500">Population, OSM buildings and historical rainfall provide separate context. They are not inputs to this susceptibility index.</p>
  </Card>;
}

export default function Analytics() {
  const [selectedId, setSelectedId] = useState("susceptibility");
  const query = useQuery({ queryKey: ["erip-analytics"], queryFn: getAnalytics, staleTime: 5 * 60_000, retry: 1 });
  const data = query.data;
  const selected = data?.datasets.find((layer) => layer.id === selectedId) || data?.datasets[0];
  const stats = selected?.statistics;
  const ready = stats?.status === "ready";
  const insight = ready ? interpretation(selected) : null;

  return <section className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-sky-200/70">Evidence & interpretation</p><h1 className="text-2xl font-semibold tracking-tight text-white">Analytics</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-400">Explore what the available datasets say about Akure South, and where the evidence stops.</p></div>
      <Link to="/map" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-neutral-300 hover:bg-white/[0.05]"><Map className="size-4" />Open risk map<ArrowUpRight className="size-3.5" /></Link>
    </header>
    {query.isLoading && <div role="status" className="flex items-center gap-3 border border-white/10 p-5 text-sm text-neutral-400"><ChartNoAxesCombined className="size-5 animate-pulse text-sky-200" />Calculating statistics from the available study-area rasters…</div>}
    {query.isError && <div role="alert" className="rounded-xl border border-amber-300/20 bg-amber-300/[0.04] p-5"><div className="flex items-start gap-3 text-sm text-amber-100"><AlertCircle className="mt-0.5 size-4 shrink-0" /><div><p>Dataset analytics are currently unavailable.</p><p className="mt-2 text-xs leading-5 text-neutral-400">{query.error.message} The ERIP API must be running with its processed datasets to calculate charts.</p><button type="button" onClick={() => query.refetch()} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-md border border-white/10 px-3 text-xs hover:bg-white/5"><RefreshCw className="size-3.5" />Retry analytics</button></div></div></div>}
    {data && <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-white/[0.07] py-3 text-[11px] text-neutral-400"><span className="inline-flex items-center gap-2"><Database className="size-3.5 text-sky-200" />{data.datasets.filter((layer) => layer.statistics.status === "ready").length} datasets with statistics</span><span>{data.study_area} · entire study area</span><span>Source dates vary · screening remains unvalidated</span></div>
      <div><label htmlFor="analytics-dataset" className="mb-2 block text-xs text-neutral-400">Dataset</label><div className="flex flex-wrap items-center justify-between gap-3"><select id="analytics-dataset" value={selected?.id || ""} onChange={(event) => setSelectedId(event.target.value)} className="min-h-11 w-full max-w-md rounded-lg border border-white/15 bg-[#101010] px-3 text-sm text-neutral-200 focus:outline-none focus:ring-2 focus:ring-sky-200">{data.datasets.map((layer) => <option key={layer.id} value={layer.id}>{layer.title}{layer.statistics.status !== "ready" ? " · statistics unavailable" : ""}</option>)}</select>{selected && <Link to="/map" state={{ layerId: selected.id }} className="inline-flex min-h-10 items-center gap-2 text-xs text-sky-200 hover:text-white">View this layer on map<ArrowUpRight className="size-3.5" /></Link>}</div></div>
      {selected && <>
        {ready && Number.isFinite(stats.coverage_percent) && stats.coverage_percent < 99.95 && <p role="note" className="rounded-lg border border-amber-200/15 bg-amber-200/[0.035] p-3 text-xs leading-5 text-amber-100/90">Partial dataset coverage · {percent(stats.coverage_percent)} of study-area grid cells have valid values. The distribution and interpretation exclude missing cells.</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
          { label: "Valid cells", value: ready ? format(stats.valid_cells, 0) : "—", note: selected.id === "rainfall" ? "Native CHIRPS grid · ~5 km" : selected.analysis_resolution },
          { label: "Median cell value", value: ready ? format(stats.median, 3) : "—", note: selected.units },
          { label: "95th percentile", value: ready ? format(stats.p95, 3) : "—", note: selected.units },
          { label: "Valid data coverage", value: ready && Number.isFinite(stats.coverage_percent) ? percent(stats.coverage_percent) : "—", note: "Raster coverage; not source completeness" },
        ].map((item) => <div key={item.label} className="rounded-xl border border-white/[0.08] bg-white/[0.015] p-4"><p className="text-[10px] uppercase tracking-wider text-neutral-500">{item.label}</p><p className="mt-2 text-2xl font-medium tracking-tight text-white">{item.value}</p><p className="mt-2 text-[11px] leading-5 text-neutral-500">{item.note}</p></div>)}</div>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(260px,1fr)]">
          <Card title={selected.title}><p className="mt-1 text-xs leading-5 text-neutral-500">Distribution within the study boundary · {selected.source_date}</p>{ready ? <Distribution layer={selected} /> : <p className="py-16 text-center text-sm text-neutral-400">No valid statistics are available for this dataset. Missing evidence is not treated as zero.</p>}</Card>
          <Card title="Reading the evidence">
            {insight ? <><div className="mt-4 flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-emerald-300" /><div><h3 className="text-xs font-medium text-emerald-200">What the data say</h3><p className="mt-2 text-xs leading-6 text-neutral-400">{insight.fact}</p></div></div><div className="mt-5 flex gap-2.5 border-t border-white/[0.07] pt-4"><Info className="mt-0.5 size-4 shrink-0 text-amber-200" /><div><h3 className="text-xs font-medium text-amber-200">What the data don’t say</h3><p className="mt-2 text-xs leading-6 text-neutral-400">{insight.limit}</p></div></div></> : <p className="mt-4 text-xs leading-6 text-neutral-400">There is insufficient valid data to generate a numerical interpretation for this layer.</p>}
            <div className="mt-5 border-t border-white/[0.07] pt-4"><p className="text-[10px] uppercase tracking-wider text-neutral-500">Source & scale</p><p className="mt-2 text-[11px] leading-5 text-neutral-400">{selected.source} · {selected.source_date}</p><p className="mt-1 text-[11px] leading-5 text-neutral-500">Native: {selected.native_resolution}<br />Analysis: {selected.analysis_resolution}</p>{(selected.source_links || []).map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" className="mt-2 mr-3 inline-flex items-center gap-1 text-[11px] text-sky-200 hover:underline">Source documentation{selected.source_links.length > 1 ? ` ${index + 1}` : ""}<ArrowUpRight className="size-3" /></a>)}</div>
          </Card>
        </div>
      </>}
      <div className="grid items-start gap-4 lg:grid-cols-2"><Exposure data={data} /><Method data={data} /></div>
      <Card title="Evidence gaps"><p className="mt-2 text-xs leading-5 text-neutral-500">Absence of a dataset does not imply absence of the condition.</p><div className="mt-4 grid gap-4 md:grid-cols-2">{data.not_available.map((item) => <div key={item.id} className="border-l-2 border-amber-200/30 pl-3"><h3 className="text-xs font-medium text-neutral-300">{item.title}</h3><p className="mt-2 text-xs leading-6 text-neutral-500">{item.reason}</p></div>)}<div className="border-l-2 border-amber-200/30 pl-3"><h3 className="text-xs font-medium text-neutral-300">Observed events & change over time</h3><p className="mt-2 text-xs leading-6 text-neutral-500">No independent flood-event inventory is available to validate the index. These static datasets cannot establish current conditions, causal relationships, or trends over time.</p></div></div></Card>
      <footer className="border-t border-white/[0.07] pt-4 text-[11px] leading-6 text-neutral-500"><p>{data.aggregation}</p><p className="mt-1">Scope: {data.scope}. Statistics calculated {new Date(data.computed_utc).toLocaleString()}; calculation time does not indicate source freshness.</p><Link to="/data-sources" className="mt-2 inline-flex items-center gap-1.5 text-neutral-300 hover:text-white">Data sources & methodology<ArrowUpRight className="size-3.5" /></Link></footer>
    </>}
  </section>;
}
