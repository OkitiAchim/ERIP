import { useEffect, useRef, useState } from "react";
import { Map, MapPin, Menu, Search, X } from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { navigationItems } from "./Sidebar";

const MAPTILER_SEARCH_URL = "https://api.maptiler.com/geocoding";

export default function Header() {
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef(null);
  const mobileNavButtonRef = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setMobileNavOpen(false);
      mobileNavButtonRef.current?.focus();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileNavOpen]);

  useEffect(() => {
    if (!searchOpen) return undefined;
    inputRef.current?.focus();
    const term = query.trim();
    const apiKey = import.meta.env.VITE_MAPTILER_API_KEY;
    if (term.length < 2) {
      setResults([]);
      setSearchError("");
      setSearching(false);
      return undefined;
    }
    if (!apiKey) {
      setResults([]);
      setSearchError("Location search is unavailable because the map key is not configured.");
      return undefined;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setSearching(true);
      setSearchError("");
      try {
        const params = new URLSearchParams({
          key: apiKey,
          language: "en",
          limit: "6",
          proximity: "5.1955,7.2571",
        });
        const response = await fetch(`${MAPTILER_SEARCH_URL}/${encodeURIComponent(term)}.json?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Location search could not reach the map search service.");
        const data = await response.json();
        setResults(data.features || []);
        if (!data.features?.length) setSearchError("No matching locations found. Try another name.");
      } catch (error) {
        if (error.name !== "AbortError") {
          setResults([]);
          setSearchError(error.message || "Location search failed. Please try again.");
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query, searchOpen]);

  const chooseLocation = (feature) => {
    const coordinates = feature.center || feature.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) return;
    const [lng, lat] = coordinates;
    const label = feature.place_name || feature.text || feature.properties?.name || "Selected location";
    navigate("/map", {
      state: { searchTarget: { lng: Number(lng), lat: Number(lat), label } },
    });
    setSearchOpen(false);
    setQuery("");
    setResults([]);
    setSearchError("");
  };

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-[#050505]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between px-4 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            ref={mobileNavButtonRef}
            type="button"
            aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-primary-navigation"
            onClick={() => {
              setSearchOpen(false);
              setMobileNavOpen((open) => !open);
            }}
            className="grid size-11 shrink-0 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.02] text-neutral-300 transition hover:border-white/15 hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 md:hidden"
          >
            {mobileNavOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
          <NavLink to="/" className="flex min-w-0 items-center gap-3">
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
        </div>

        <div className="relative flex items-center gap-2">
          <button
            type="button"
            aria-expanded={searchOpen}
            aria-controls="location-search-panel"
            onClick={() => {
              setMobileNavOpen(false);
              setSearchOpen((open) => !open);
            }}
            className="flex h-11 items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2 text-xs text-neutral-400 transition hover:border-white/10 hover:text-neutral-200 sm:h-9 sm:px-3"
          >
            <Search className="size-3.5" />
            <span className="hidden sm:inline">Search locations</span>
            <kbd className="ml-4 hidden rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-neutral-600 sm:inline">/</kbd>
          </button>

          {searchOpen && (
            <div id="location-search-panel" className="absolute right-0 top-12 z-[60] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-white/10 bg-[#090909]/[0.98] shadow-2xl backdrop-blur-xl">
              <div className="flex items-center gap-2 border-b border-white/[0.07] px-3">
                <Search className="size-4 shrink-0 text-neutral-500" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setSearchOpen(false);
                    if (event.key === "Enter" && results[0]) chooseLocation(results[0]);
                  }}
                  placeholder="Search a city, address, or place"
                  aria-label="Search a city, address, or place"
                  className="h-12 min-w-0 flex-1 bg-transparent text-sm text-neutral-100 outline-none placeholder:text-neutral-600"
                />
                <button type="button" aria-label="Close location search" onClick={() => setSearchOpen(false)} className="grid size-7 place-items-center rounded-md text-neutral-500 hover:bg-white/[0.06] hover:text-neutral-200">
                  <X className="size-4" />
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto p-2">
                {searching && <p className="px-3 py-4 text-xs text-neutral-500">Searching locations…</p>}
                {!searching && searchError && <p role="status" className="px-3 py-4 text-xs text-neutral-400">{searchError}</p>}
                {!searching && !searchError && query.trim().length < 2 && <p className="px-3 py-4 text-xs text-neutral-500">Search places anywhere. ERIP currently has supporting risk data for Akure South.</p>}
                {!searching && results.map((feature) => (
                  <button key={feature.id || `${feature.text}-${feature.place_name}`} type="button" onClick={() => chooseLocation(feature)} className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-white/[0.06] focus-visible:bg-white/[0.06] focus-visible:outline-none">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-amber-200" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-neutral-200">{feature.text || feature.properties?.name || "Location"}</span>
                      <span className="mt-0.5 block truncate text-xs text-neutral-500">{feature.place_name || feature.properties?.address || ""}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <nav
        id="mobile-primary-navigation"
        aria-label="Primary navigation"
        className={`${mobileNavOpen ? "block" : "hidden"} border-t border-white/[0.07] bg-[#070707] md:hidden`}
      >
        <div className="mx-auto max-w-[1600px] space-y-1 px-4 py-3">
          {navigationItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 ${
                  isActive
                    ? "bg-white/[0.08] text-white"
                    : "text-neutral-400 hover:bg-white/[0.04] hover:text-neutral-100"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`size-4 ${isActive ? "text-white" : "text-neutral-500"}`} />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </header>
  );
}

