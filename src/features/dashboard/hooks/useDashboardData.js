import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { dashboardService } from "../services/dashboardService.js";

export default function useDashboardData(user) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const snapshot = useSyncExternalStore(
    dashboardService.subscribe,
    dashboardService.getSnapshot,
    dashboardService.getSnapshot,
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await dashboardService.getDashboardData(user));
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh, snapshot]);

  return { data, loading, error, refresh };
}
