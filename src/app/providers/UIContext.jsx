import { createContext, useContext, useEffect, useState } from "react";
import { getStoredValue, setStoredValue } from "../../shared/storage/localStore.js";

const UIContext = createContext(null);

function readLocale() {
  const locale = getStoredValue("veer-academy-locale");
  return ["en", "mr", "hi"].includes(locale) ? locale : "en";
}

export function UIProvider({ children }) {
  const [locale, setLocale] = useState(readLocale);
  const [search, setSearch] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [recordModal, setRecordModal] = useState(null);
  const [studentOverview, setStudentOverview] = useState(null);
  const [courseOverview, setCourseOverview] = useState(null);
  const [toast, setToast] = useState("");
  const [passwordModal, setPasswordModal] = useState(false);

  useEffect(() => {
    setStoredValue("veer-academy-locale", locale);
  }, [locale]);

  return (
    <UIContext.Provider value={{
      locale, setLocale, search, setSearch, sidebarOpen, setSidebarOpen,
      collapsed, setCollapsed, mobileSearchOpen, setMobileSearchOpen,
      recordModal, setRecordModal, studentOverview, setStudentOverview,
      courseOverview, setCourseOverview, toast, setToast, passwordModal,
      setPasswordModal,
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
