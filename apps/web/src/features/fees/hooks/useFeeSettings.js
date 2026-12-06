import { useEffect, useState } from "react";
import { getStudentFeeAmountsForUser, setStudentFee } from "../services/feeSettingsService.js";

export default function useFeeSettings(user) {
  const [studentFees, setStudentFees] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getStudentFeeAmountsForUser(user)
      .then((fees) => {
        if (active) setStudentFees(fees);
      })
      .catch((caughtError) => {
        if (active) setError(caughtError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [user]);

  return { studentFees, loading, error, setStudentFee };
}
