import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import AppShell from "../components/layout/AppShell";

const Dashboard = lazy(() => import("../pages/Dashboard/Dashboard"));
const RiskMap = lazy(() => import("../pages/RiskMap/RiskMap"));
const Analytics = lazy(() => import("../pages/Analytics/Analytics"));
const Locations = lazy(() => import("../pages/Locations/Locations"));
const Reports = lazy(() => import("../pages/Reports/Reports"));
const DataSources = lazy(() => import("../pages/DataSources/DataSources"));

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Suspense fallback={<p className="py-12 text-sm text-neutral-500">Loading dashboard…</p>}><Dashboard /></Suspense>} />
        <Route path="/map" element={<Suspense fallback={<p className="py-12 text-sm text-neutral-500">Loading map…</p>}><RiskMap /></Suspense>} />
        <Route path="/analytics" element={<Suspense fallback={<p className="py-12 text-sm text-neutral-500">Loading analytics…</p>}><Analytics /></Suspense>} />
        <Route path="/locations" element={<Suspense fallback={<p className="py-12 text-sm text-neutral-500">Loading locations…</p>}><Locations /></Suspense>} />
        <Route path="/reports" element={<Suspense fallback={<p className="py-12 text-sm text-neutral-500">Loading reports…</p>}><Reports /></Suspense>} />
        <Route path="/data-sources" element={<Suspense fallback={<p className="py-12 text-sm text-neutral-500">Loading sources…</p>}><DataSources /></Suspense>} />
      </Route>
    </Routes>
  );
}
