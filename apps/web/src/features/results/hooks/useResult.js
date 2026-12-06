import { useCallback, useEffect, useState } from "react";
import { getResultsForUser } from "../services/resultService.js";

export default function useResult(user) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await getResultsForUser(user));
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setLoading(false);
    }
  }, [user]);
  useEffect(() => { refresh(); }, [refresh]);
  return { data, total: data.length, loading, error, refresh };
}
