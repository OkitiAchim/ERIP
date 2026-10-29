import { NavLink } from "react-router-dom";
import {
  Database,
  ChartNoAxesCombined,
  LayoutDashboard,
  Map,
  MapPinned,
  MessageSquareWarning,
} from "lucide-react";

export const navigationItems = [
  {
    to: "/",
    label: "Overview",
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: "/map",
    label: "Risk Map",
    icon: Map,
  },
  {
    to: "/analytics",
    label: "Analytics",
    icon: ChartNoAxesCombined,
  },
  {
    to: "/locations",
    label: "Locations",
    icon: MapPinned,
  },
  {
    to: "/reports",
    label: "Community Reports",
    icon: MessageSquareWarning,
  },
  {
    to: "/data-sources",
    label: "Data Sources",
    icon: Database,
  },
];

export default function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 border-r border-white/[0.07] md:block">
      <div className="sticky top-16 flex h-[calc(100vh-4rem)] flex-col p-4">
        <div className="mb-6 px-2">
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-neutral-600">
            Workspace
          </p>
        </div>

        <nav className="space-y-1">
          {navigationItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                  isActive
                    ? "bg-white/[0.08] text-white"
                    : "text-neutral-500 hover:bg-white/[0.04] hover:text-neutral-200"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`size-4 transition-colors ${
                      isActive
                        ? "text-white"
                        : "text-neutral-600 group-hover:text-neutral-300"
                    }`}
                  />

                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </aside>
  );
}

