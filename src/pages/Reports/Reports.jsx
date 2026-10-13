import { CalendarDays, CheckCircle2, ClipboardList, MapPin, ShieldCheck } from "lucide-react";

const plannedSteps = [
  { title: "Capture a location-based report", detail: "Record an event category, observation date, and map location within the supported study area.", icon: ClipboardList },
  { title: "Attach supporting context", detail: "Add an optional description or image under clear privacy, safety, and retention controls.", icon: CalendarDays },
  { title: "Moderate before publication", detail: "Check location, date, duplicates, and evidence before marking a report as reviewed.", icon: ShieldCheck },
];

export default function Reports() {
  return (
    <section className="mx-auto max-w-4xl space-y-8">
      <div>
        <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-neutral-600">Community observations</p>
        <h1 className="text-2xl font-semibold text-white">Community Reports</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">A planned evidence layer for verified, location-specific observations that complement ERIP’s environmental datasets.</p>
      </div>

      <div className="flex gap-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.04] p-4">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-amber-300/15 bg-amber-300/[0.05]"><CalendarDays className="size-4 text-amber-200" /></div>
        <div><p className="text-sm font-medium text-amber-100">Reporting is not yet available</p><p className="mt-1 text-xs leading-5 text-amber-100/60">ERIP does not currently collect or store community reports. Submissions will open when review and privacy safeguards are in place.</p></div>
      </div>

      <article className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 sm:p-6">
        <p className="text-[10px] uppercase tracking-wider text-neutral-600">Planned capability</p>
        <h2 className="mt-2 text-lg font-medium text-white">Verified reports as complementary evidence</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">The planned release will support dated, geolocated observations within Akure South, with optional descriptions or images. Reports will remain pending until reviewed and approved by a moderator.</p>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {plannedSteps.map(({ title, detail, icon: Icon }, index) => <div key={title} className="rounded-xl border border-white/[0.06] bg-black/20 p-4"><div className="flex items-center justify-between"><Icon className="size-4 text-neutral-400" /><span className="text-[10px] text-neutral-600">0{index + 1}</span></div><h3 className="mt-4 text-xs font-medium text-neutral-200">{title}</h3><p className="mt-2 text-[11px] leading-5 text-neutral-600">{detail}</p></div>)}
        </div>
      </article>

      <div className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-xl border border-white/[0.07] p-5"><div className="flex items-center gap-2"><MapPin className="size-4 text-neutral-400" /><h3 className="text-sm font-medium text-neutral-200">Initial study-area coverage</h3></div><p className="mt-2 text-xs leading-5 text-neutral-500">The first release is planned for Akure South, aligned with ERIP’s current boundary and processed datasets. Locations outside this area will remain outside supported report coverage.</p></article>
        <article className="rounded-xl border border-white/[0.07] p-5"><div className="flex items-center gap-2"><CheckCircle2 className="size-4 text-neutral-400" /><h3 className="text-sm font-medium text-neutral-200">Separate reports from model validation</h3></div><p className="mt-2 text-xs leading-5 text-neutral-500">Reviewed observations will provide local context, but they will not automatically alter map scores. Validating susceptibility requires an independent, dated flood-event record and a documented evaluation.</p></article>
      </div>

      <p className="border-t border-white/[0.07] pt-4 text-xs leading-5 text-neutral-600">Release readiness includes an assigned moderation process, informed consent, privacy and retention controls, safe attachment handling, and a clear response path for abusive or inaccurate submissions.</p>
    </section>
  );
}
