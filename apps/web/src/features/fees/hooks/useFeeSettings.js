import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  feeSettingsService,
  getFeeQrCodeForUser,
  getStudentFeeAmountsForUser,
  setFeeQrCode,
  setStudentFee,
} from "../services/feeSettingsService.js";

export default function useFeeSettings(user) {
  const [data, setData] = useState({ studentFees: {}, feeQrCode: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const snapshot = useSyncExternalStore(
    feeSettingsService.subscribe,
    feeSettingsService.getSnapshot,
    feeSettingsService.getSnapshot,
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [studentFees, feeQrCode] = await Promise.all([
        getStudentFeeAmountsForUser(user),
        getFeeQrCodeForUser(user),
      ]);
      setData({ studentFees, feeQrCode });
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh, snapshot]);

  return { ...data, data, loading, error, refresh, setFeeQrCode, setStudentFee };
}
