import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { pagePaths } from "../constants/index.js";
import { useUI } from "../../app/providers/UIContext.jsx";

export default function usePageNavigation() {
  const navigate = useNavigate();
  const { setSearch, setSidebarOpen } = useUI();
  return useCallback((page) => {
    const path = pagePaths[page];
    if (!path) return;
    setSearch("");
    setSidebarOpen(false);
    navigate(path);
  }, [navigate, setSearch, setSidebarOpen]);
}
