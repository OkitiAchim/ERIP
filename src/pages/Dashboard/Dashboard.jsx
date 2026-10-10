import {
  ArrowUpRight,
  Database,
  Map,
  Satellite,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";

const coverage = [
  {
    label: "Elevation",
    status: "Available",
  },
  {
    label: "Rainfall",
    status: "Available",
  },
  {
    label: "Land cover",
    status: "Available",
  },
  {
    label: "Population",
    status: "Available",
  },
];

const intelligence = [
  {
    title: "Flood exposure",
    description:
      "Assess how terrain, rainfall, drainage and proximity to water influence localized flood exposure.",
    icon: Map,
  },
  {
    title: "Heat exposure",
    description:
      "Examine heat conditions alongside vegetation, built-up areas and population exposure.",
    icon: Satellite,
  },
  {
    title: "Environmental pressure",
    description:
      "Identify areas requiring further investigation using environmental and land-use evidence.",
    icon: ShieldCheck,
  },
];

export default function Dashboard() {
  return (
    <section className="space-y-10">
      {/* Introduction */}
      <div className="max-w-3xl">
        <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-neutral-500">
          Environmental intelligence
        </p>

        <h1 className="text-3xl font-semibold tracking-tight md:text-5xl">
          Understand environmental conditions spatially.
        </h1>

        <p className="mt-4 max-w-2xl text-sm leading-6 text-neutral-400 md:text-base">
          Explore environmental evidence across Nigeria using geospatial
          datasets, spatial analysis and location-based intelligence.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/map"
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition hover:bg-neutral-200"
          >
            Explore risk map
            <ArrowUpRight className="size-4" />
          </Link>

          <Link
            to="/data-sources"
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.02] px-4 py-2.5 text-sm font-medium text-neutral-300 transition hover:bg-white/[0.05] hover:text-white"
          >
            <Database className="size-4" />
            View data sources
          </Link>
        </div>
      </div>

      {/* Intelligence areas */}
      <div>
        <div className="mb-4">
          <h2 className="text-sm font-medium text-white">Intelligence areas</h2>

          <p className="mt-1 text-xs text-neutral-500">
            Environmental conditions currently being developed for spatial
            analysis.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {intelligence.map(({ title, description, icon: Icon }) => (
            <div
              key={title}
              className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-5 transition-colors hover:bg-white/[0.035]"
            >
              <div className="mb-5 grid size-9 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.03]">
                <Icon className="size-4 text-neutral-300" />
              </div>

              <h3 className="text-sm font-medium text-white">{title}</h3>

              <p className="mt-2 text-sm leading-6 text-neutral-500">
                {description}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Map entry */}
      <div>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-sm font-medium text-white">Spatial overview</h2>

            <p className="mt-1 text-xs text-neutral-500">
              Explore environmental conditions by location.
            </p>
          </div>

          <Link
            to="/map"
            className="hidden items-center gap-1.5 text-xs text-neutral-500 transition hover:text-white sm:flex"
          >
            Open map
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>

        <Link
          to="/map"
          className="group relative block min-h-100 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#090909]"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(255,255,255,.06),transparent_45%)]" />

          <div className="absolute inset-0 opacity-30">
            <div className="absolute left-[18%] top-[32%] size-1.5 rounded-full bg-white" />
            <div className="absolute left-[43%] top-[55%] size-1.5 rounded-full bg-white" />
            <div className="absolute left-[64%] top-[38%] size-1.5 rounded-full bg-white" />
            <div className="absolute left-[76%] top-[65%] size-1.5 rounded-full bg-white" />
          </div>

          <div className="absolute inset-0 grid place-items-center">
            <div className="text-center">
              <div className="mx-auto mb-4 grid size-11 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.04] transition group-hover:bg-white/[0.07]">
                <Map className="size-5 text-neutral-300" />
              </div>

              <p className="text-sm font-medium text-white">
                Explore the environmental map
              </p>

              <p className="mt-1 text-xs text-neutral-500">
                Open the spatial workspace
              </p>
            </div>
          </div>
        </Link>
      </div>

      {/* Data coverage */}
      <div>
        <div className="mb-4">
          <h2 className="text-sm font-medium text-white">Data coverage</h2>

          <p className="mt-1 text-xs text-neutral-500">
            Core datasets supporting the environmental analysis.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {coverage.map(({ label, status }) => (
            <div
              key={label}
              className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3"
            >
              <span className="text-sm text-neutral-300">{label}</span>

              <span className="text-[11px] text-neutral-600">{status}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
