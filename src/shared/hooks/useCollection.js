import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

export default function useCollection(service, user, query = {}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [result, setResult] = useState({ data: [], total: 0, unfilteredData: null, summary: null });
  const stableQuery = useMemo(() => query, [JSON.stringify(query)]);

  const snapshot = useSyncExternalStore(
    service.subscribe,
    service.getSnapshot,
    service.getSnapshot,
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loaded = await service.list({ ...stableQuery, user });
      setResult({
        data: loaded.data,
        total: loaded.total,
        unfilteredData: loaded.unfilteredData,
        summary: loaded.summary,
      });
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setLoading(false);
    }
  }, [service, stableQuery, user]);

  useEffect(() => {
    refresh();
  }, [refresh, snapshot]);

  const actions = useMemo(() => ({
    create: service.create,
    update: service.update,
    remove: service.remove,
  }), [service]);

  return {
    ...result,
    loading,
    error,
    refresh,
    ...actions,
  };
}
