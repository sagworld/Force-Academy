import { useCallback, useEffect, useState } from "react";
import { getAcademyProfilesForUser } from "../services/academyProfileService.js";

export default function useAcademyProfile(user) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setData([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      setData(await getAcademyProfilesForUser(user));
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { data, loading, error, refresh };
}
