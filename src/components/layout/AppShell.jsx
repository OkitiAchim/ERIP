import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import Header from "./Header";
import AssistantWidget from "@/components/assistant/AssistantWidget";
import { AssistantContextProvider } from "@/components/assistant/AssistantContext";

export default function AppShell() {
  const isMap = useLocation().pathname === "/map";
  return (
    <AssistantContextProvider>
      <div className="min-h-screen bg-[#050505] text-neutral-100">
        <Header />

        <div className={`mx-auto flex ${isMap ? "" : "max-w-[1600px]"}`}>
          <Sidebar />

          <main className={`min-w-0 flex-1 ${isMap ? "" : "p-4 md:p-6"}`}>
            <Outlet />
          </main>
        </div>
      </div>
      <AssistantWidget />
    </AssistantContextProvider>
  );
}
