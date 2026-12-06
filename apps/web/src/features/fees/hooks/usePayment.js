import { useEffect, useMemo, useState } from "react";
import { paymentService } from "../services/paymentService.js";

export default function usePayment(user, query = {}) {
  const stableQuery = useMemo(() => query, [JSON.stringify(query)]);
  const [result, setResult] = useState({ data: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadId, setReloadId] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    paymentService.list({ ...stableQuery, user })
      .then((loaded) => {
        if (active) setResult(loaded);
      })
      .catch((caughtError) => {
        if (active) setError(caughtError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [stableQuery, user, reloadId]);

  return {
    ...result,
    loading,
    error,
    refresh: () => setReloadId((current) => current + 1),
  };
}
