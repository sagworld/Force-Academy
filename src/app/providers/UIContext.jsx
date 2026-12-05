import { createContext, useContext, useEffect, useState } from "react";
import {
  getLocalePreference, saveLocalePreference,
} from "../../shared/services/uiPreferencesService.js";

const UIContext = createContext(null);

export function UIProvider({ children }) {
  const [locale, setLocale] = useState("en");
  const [localeLoaded, setLocaleLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    let active = true;
    getLocalePreference()
      .then((storedLocale) => {
        if (active) setLocale(storedLocale);
      })
      .catch((error) => {
        console.error("Could not restore the language preference.", error);
      })
      .finally(() => {
        if (active) setLocaleLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!localeLoaded) return;
    saveLocalePreference(locale).catch((error) => {
      console.error("Could not save the language preference.", error);
    });
  }, [locale, localeLoaded]);

  return (
    <UIContext.Provider value={{
      locale, setLocale, search, setSearch, sidebarOpen, setSidebarOpen,
      collapsed, setCollapsed, mobileSearchOpen, setMobileSearchOpen,
      toast, setToast,
    }}>
      {children}
    </UIContext.Provider>
  );
}

export function useUI() {
  const context = useContext(UIContext);
  if (!context) throw new Error("useUI must be used within UIProvider.");
  return context;
}
