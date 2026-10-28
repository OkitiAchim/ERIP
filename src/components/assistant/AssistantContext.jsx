import { createContext, useContext, useMemo, useState } from "react";

const AssistantContext = createContext(null);

export function AssistantContextProvider({ children }) {
  const [mapContext, setMapContext] = useState(null);
  const value = useMemo(() => ({ mapContext, setMapContext }), [mapContext]);
  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

export function useAssistantContext() {
  const context = useContext(AssistantContext);
  if (!context) throw new Error("useAssistantContext must be used inside AssistantContextProvider.");
  return context;
}
