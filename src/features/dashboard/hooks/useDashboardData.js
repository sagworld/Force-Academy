import { useMemo, useSyncExternalStore } from "react";
import { getDataSnapshot, subscribeToData } from "../../../shared/storage/index.js";
import { getDashboardData } from "../services/dashboardService.js";

export default function useDashboardData(user) {
  const snapshot = useSyncExternalStore(subscribeToData, getDataSnapshot, getDataSnapshot);
  return useMemo(() => ({
    data: getDashboardData(user),
    loading: false,
    error: null,
  }), [snapshot, user]);
}
