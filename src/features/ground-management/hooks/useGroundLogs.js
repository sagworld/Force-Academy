import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { groundLogService } from "../services/groundLogService.js";

export default function useGroundLogs(user) {
  const [data, setData] = useState({ entries: [], targets: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const snapshot = useSyncExternalStore(
    groundLogService.subscribe,
    groundLogService.getSnapshot,
    groundLogService.getSnapshot,
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [entries, targets] = await Promise.all([
        groundLogService.getGroundLogsForUser(user),
        groundLogService.getGroundTargetsForUser(user),
      ]);
      setData({ entries, targets });
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh, snapshot]);

  return {
    ...data,
    data,
    loading,
    error,
    refresh,
    saveGroundLog: groundLogService.saveGroundLog,
    saveGroundTargets: groundLogService.saveGroundTargets,
  };
}
