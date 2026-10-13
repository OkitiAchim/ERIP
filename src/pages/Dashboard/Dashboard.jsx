import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  Database,
  Layers3,
  Map,
  MapPin,
  ShieldAlert,
} from "lucide-react";
import { Link } from "react-router-dom";
import MethodologyTooltip from "@/components/MethodologyTooltip";
import { apiUrl, getLayerCatalog } from "@/services/eripApi";

function formatDate(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not recorded"
    : new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(date);
}

export default function Dashboard() {
  const catalogQuery = useQuery({
    queryKey: ["erip-layer-catalog"],
    queryFn: getLayerCatalog,
    staleTime: 60_000,
    retry: 1,
  });
  const catalog = catalogQuery.data;
  const layers = catalog?.layers || [];
  const unavailable = catalog?.not_available || [];
  const inventoriedVectors = (catalog?.vector_sources || []).filter(
    (source) => source.status,
  );
  const susceptibility = layers.find((layer) => layer.id === "susceptibility");
  const grid = catalog?.grid;

  return (
    <section className="space-y-10">
      <header className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-white/[0.045] via-white/[0.02] to-transparent p-6 md:p-8">
        <div className="flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-200/75">
              ERIP <span className="px-1.5 text-neutral-700">/</span>{" "}
              Environmental intelligence
            </p>
            <h1 className="mt-4 max-w-2xl text-3xl font-semibold leading-tight tracking-tight text-white md:text-4xl lg:text-[2.75rem]">
              Explore environmental conditions through mapped evidence.
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-400">
              Explore mapped conditions, supporting data, and known limits
              across the areas ERIP currently covers.
            </p>
            <div
              className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-neutral-400"
              aria-label="Current data coverage"
            >
              <span className="inline-flex items-center gap-2">
                <MapPin className="size-3.5 text-sky-200" />
                {catalogQuery.isLoading
                  ? "Loading study area"
                  : catalogQuery.isError
                    ? "Study area unavailable"
                    : catalog?.study_area || "Study area unavailable"}
              </span>
              <span className="inline-flex items-center gap-2">
                <Layers3 className="size-3.5 text-sky-200" />
                {catalogQuery.isLoading
                  ? "Loading layers"
                  : `${layers.length} available layers`}
              </span>
              <span className="inline-flex items-center gap-2">
                <Map className="size-3.5 text-sky-200" />
                {grid?.cell_size_m
                  ? `${grid.cell_size_m} m analysis grid`
                  : "Resolution varies by layer"}
              </span>
              {susceptibility && (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300/15 bg-amber-300/[0.04] px-2 py-1 text-[10px] font-medium text-amber-100/80">
                  <ShieldAlert className="size-3" />
                  <MethodologyTooltip>Relative screening · unvalidated</MethodologyTooltip>
                </span>
              )}
            </div>
          </div>
          <nav
            aria-label="Dashboard actions"
            className="flex shrink-0 flex-wrap gap-2.5"
          >
            <Link
              to="/map"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition hover:bg-neutral-200"
            >
              Open risk map <ArrowUpRight className="size-4" />
            </Link>
            <Link
              to="/data-sources"
              className="inline-flex items-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.025] px-4 py-2.5 text-sm font-medium text-neutral-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Database className="size-4" />
              Data &amp; methods
            </Link>
          </nav>
        </div>
      </header>

      {catalogQuery.isLoading && (
        <p className="text-sm text-neutral-500">
          Loading the current Akure South data catalog…
        </p>
      )}
      {catalogQuery.isError && (
        <div className="flex max-w-2xl gap-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.04] p-4 text-sm text-amber-100">
          <AlertCircle className="size-4 shrink-0" />
          <span>
            The live layer catalog is unavailable. Start the ERIP API to load
            the current available layers and evidence gaps.
          </span>
        </div>
      )}

      {catalog && (
        <>
          <section aria-label="Current project status">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <h2 className="text-sm font-medium text-white">
                  Current coverage
                </h2>
                <p className="mt-1 text-xs text-neutral-500">
                  Live counts and status from the ERIP layer catalog.
                </p>
              </div>
              <span className="hidden items-center gap-1.5 text-[10px] text-neutral-600 sm:inline-flex">
                <CalendarClock className="size-3.5" /> Catalog updated{" "}
                {formatDate(catalog.generated_utc)}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <article className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <p className="text-[10px] uppercase tracking-wider text-neutral-600">
                  Study area
                </p>
                <p className="mt-2 flex items-center gap-2 text-sm font-medium text-neutral-200">
                  <MapPin className="size-4 text-amber-200" />
                  {catalog.study_area}
                </p>
                <p className="mt-1 text-[11px] text-neutral-500">
                  Akure South LGA only
                </p>
              </article>
              <article className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <p className="text-[10px] uppercase tracking-wider text-neutral-600">
                  Available map layers
                </p>
                <p className="mt-2 flex items-center gap-2 text-sm font-medium text-neutral-200">
                  <Layers3 className="size-4 text-sky-200" />
                  {layers.length} available
                </p>
                <p className="mt-1 text-[11px] text-neutral-500">
                  Terrain, drainage, land cover, exposure, rainfall and
                  susceptibility
                </p>
              </article>
              <article className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <p className="text-[10px] uppercase tracking-wider text-neutral-600">
                  Analysis grid
                </p>
                <p className="mt-2 text-sm font-medium text-neutral-200">
                  {grid?.cell_size_m
                    ? `${grid.cell_size_m} m`
                    : "See layer metadata"}
                </p>
                <p className="mt-1 text-[11px] text-neutral-500">
                  {grid?.crs || "Resolution varies by layer"}
                  {grid?.width && grid?.height
                    ? ` · ${grid.width} × ${grid.height} cells`
                    : ""}
                </p>
              </article>
              <article className="rounded-xl border border-amber-300/15 bg-amber-300/[0.035] p-4">
                <p className="text-[10px] uppercase tracking-wider text-amber-200/70">
                  Method status
                </p>
                <p className="mt-2 flex items-center gap-2 text-sm font-medium text-amber-100">
                  <ShieldAlert className="size-4" />
                  <MethodologyTooltip>{catalog.method_status || "Screening"}</MethodologyTooltip>
                </p>
                <p className="mt-1 text-[11px] text-amber-100/60">
                  Susceptibility has no independent flood-event validation.
                </p>
              </article>
            </div>
          </section>

          <section>
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <h2 className="text-sm font-medium text-white">
                  Available evidence
                </h2>
                <p className="mt-1 text-xs text-neutral-500">
                  Layer names and source dates are read from the active catalog.
                </p>
              </div>
              <Link
                to="/data-sources"
                className="inline-flex items-center gap-1.5 text-xs text-neutral-500 transition hover:text-white"
              >
                All source details <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {layers.map((layer) => (
                <article
                  key={layer.id}
                  className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-neutral-600">
                        {layer.domain}
                      </p>
                      <h3 className="mt-1 text-sm font-medium text-neutral-200">
                        {layer.title}
                      </h3>
                    </div>
                    <span className="shrink-0 rounded-md border border-emerald-300/15 px-2 py-1 text-[9px] uppercase tracking-wider text-emerald-200">
                      Available
                    </span>
                  </div>
                  <p className="mt-3 text-[11px] text-neutral-500">
                    {layer.source_date || "Source date not recorded"} ·{" "}
                    {layer.analysis_resolution ||
                      layer.native_resolution ||
                      "Scale not recorded"}
                  </p>
                  {layer.caveat && (
                    <p className="mt-2 text-[11px] leading-5 text-neutral-600">
                      {layer.id === "susceptibility" ? (
                        <MethodologyTooltip>{layer.caveat}</MethodologyTooltip>
                      ) : (
                        layer.caveat
                      )}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </section>

          {susceptibility && (
            <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <Link
                to="/map"
                className="group relative block min-h-64 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#090909]"
              >
                {susceptibility.image_url && (
                  <img
                    src={apiUrl(susceptibility.image_url)}
                    alt="Flood susceptibility screening preview for Akure South"
                    className="absolute inset-0 size-full object-contain opacity-80 transition group-hover:opacity-100"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#050505]/95 via-[#050505]/10 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5">
                  <div>
                    <span className="rounded-md border border-amber-300/20 bg-black/60 px-2 py-1 text-[9px] uppercase tracking-wider text-amber-200">
                      <MethodologyTooltip focusable={false}>Relative · unvalidated</MethodologyTooltip>
                    </span>
                    <p className="mt-3 text-sm font-medium text-white">
                      {susceptibility.title}
                    </p>
                    <p className="mt-1 text-xs text-neutral-400">
                      Open the interactive map for layers and point profiles.
                    </p>
                  </div>
                  <ArrowUpRight className="size-4 shrink-0 text-neutral-300" />
                </div>
              </Link>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
                <p className="text-[10px] uppercase tracking-wider text-neutral-600">
                  How to read this
                </p>
                <h3 className="mt-2 text-lg font-medium text-white">
                  A screening index, not a prediction
                </h3>
                <p className="mt-3 text-sm leading-6 text-neutral-500">
                  The relative susceptibility layer combines drainage
                  concentration, inverse terrain slope, and built-up land-cover
                  fraction. Population, building footprints, and historical
                  rainfall are separate context layers; they are not folded into
                  the susceptibility index.
                </p>
                <p className="mt-3 border-t border-white/[0.06] pt-3 text-xs leading-5 text-neutral-600">
                  No flood-event inventory is available to test the index. Do
                  not use it to infer flood depth, probability, extent, or
                  warnings.
                </p>
              </div>
            </section>
          )}

          {inventoriedVectors.length > 0 && (
            <section>
              <div className="mb-4">
                <h2 className="text-sm font-medium text-white">
                  Inventoried, not mapped yet
                </h2>
                <p className="mt-1 text-xs text-neutral-500">
                  These source files exist in the data inventory but are not
                  available as map layers.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {inventoriedVectors.map((source) => (
                  <article
                    key={source.id}
                    className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4"
                  >
                    <p className="text-sm font-medium text-neutral-200">
                      {source.title}
                    </p>
                    <p className="mt-2 text-xs leading-5 text-neutral-500">
                      {source.status}
                    </p>
                    <p className="mt-2 text-[10px] text-neutral-600">
                      Capture date: {source.source_date || "not recorded"} ·{" "}
                      {source.license || "License details require review"}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="mb-4">
              <h2 className="text-sm font-medium text-white">
                Not yet supported
              </h2>
              <p className="mt-1 text-xs text-neutral-500">
                These are known evidence gaps, not active map products.
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {unavailable.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-amber-300/10 bg-amber-300/[0.025] p-4"
                >
                  <p className="text-sm font-medium text-neutral-200">
                    {item.title}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-neutral-500">
                    {item.reason}
                  </p>
                </article>
              ))}
              <article className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <p className="text-sm font-medium text-neutral-200">
                  Akure North
                </p>
                <p className="mt-2 text-xs leading-5 text-neutral-500">
                  Not included in the current study boundary or processed map
                  layers. City-wide coverage needs a confirmed Akure North
                  boundary and complete, separately processed source coverage.
                </p>
              </article>
              <article className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <p className="text-sm font-medium text-neutral-200">
                  Observed flood events
                </p>
                <p className="mt-2 text-xs leading-5 text-neutral-500">
                  No independent dated flood-event inventory is present to
                  calibrate or evaluate the susceptibility index. Its{" "}
                  <MethodologyTooltip>relative classes remain unvalidated</MethodologyTooltip>.
                </p>
              </article>
              <article className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <p className="text-sm font-medium text-neutral-200">
                  Community observations
                </p>
                <p className="mt-2 text-xs leading-5 text-neutral-500">
                  Community Reports is a proposed feature; there is no
                  submission or moderation service yet.
                </p>
              </article>
            </div>
          </section>
        </>
      )}

      <section className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] pt-5">
        <p className="max-w-2xl text-xs leading-5 text-neutral-600">
          Source ages differ: WorldPop is 2020, land cover is 2021, rainfall is
          historical 1991–2020, and the OSM building capture date is not
          recorded.
        </p>
        <Link
          to="/locations"
          className="inline-flex items-center gap-1.5 text-xs text-neutral-400 transition hover:text-white"
        >
          Study area details <Map className="size-3.5" />
        </Link>
      </section>
    </section>
  );
}
