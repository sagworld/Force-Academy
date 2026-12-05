import { useMemo, useSyncExternalStore } from "react";
import { getDataSnapshot, subscribeToData } from "../../../shared/storage/index.js";
import { getFeeQrCodeForUser, getStudentFeeAmountsForUser } from "../index.js";

export default function useFeeSettings(user) {
  const snapshot = useSyncExternalStore(subscribeToData, getDataSnapshot, getDataSnapshot);
  return useMemo(() => ({
    studentFees: getStudentFeeAmountsForUser(user),
    feeQrCode: getFeeQrCodeForUser(user),
  }), [snapshot, user]);
}
