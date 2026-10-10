import { NavLink } from "react-router-dom";
import { Map, Search } from "lucide-react";

export default function Header() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-[#050505]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between px-4 md:px-6">
        <NavLink to="/" className="flex items-center gap-3">
          <div className="grid size-8 place-items-center rounded-lg border border-white/10 bg-white/[0.04]">
            <Map className="size-4" />
          </div>

          <div>
            <div className="text-sm font-semibold tracking-tight">ERIP</div>

            <div className="hidden text-[10px] uppercase tracking-[0.2em] text-neutral-500 sm:block">
              Environmental Intelligence
            </div>
          </div>
        </NavLink>

        <div className="hidden items-center gap-2 md:flex">
          <button
            type="button"
            className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 text-xs text-neutral-500 transition hover:border-white/10 hover:text-neutral-300"
          >
            <Search className="size-3.5" />
            <span>Search locations</span>
            <kbd className="ml-4 rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-neutral-600">
              /
            </kbd>
          </button>
        </div>
      </div>
    </header>
  );
}
