import { Route, Routes } from "react-router-dom";
import AppShell from "../components/layout/AppShell";

import Dashboard from "../pages/Dashboard/Dashboard";
import RiskMap from "../pages/RiskMap/RiskMap";
import Locations from "../pages/Locations/Locations";
import Reports from "../pages/Reports/Reports";
import DataSources from "../pages/DataSources/DataSources";

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/map" element={<RiskMap />} />
        <Route path="/locations" element={<Locations />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/data-sources" element={<DataSources />} />
      </Route>
    </Routes>
  );
}
