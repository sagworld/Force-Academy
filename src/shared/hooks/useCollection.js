import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getDataSnapshot, subscribeToData } from "../storage/index.js";

export default function useCollection(service, user) {
  const snapshot = useSyncExternalStore(subscribeToData, getDataSnapshot, getDataSnapshot);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [fetchedData, setFetchedData] = useState([]);
  const data = useMemo(() => {
    if (service.getAllSync) {
      return user ? service.getForUserSync(user) : service.getAllSync();
    }
    return fetchedData;
  }, [service, snapshot, user, fetchedData]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loaded = user && service.getForUser
        ? await service.getForUser(user)
        : await service.getAll();
      setFetchedData(loaded);
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setLoading(false);
    }
  }, [service, user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { data, loading, error, refresh };
}
