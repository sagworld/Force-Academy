import { useMemo, useSyncExternalStore } from "react";
import { getDataSnapshot, subscribeToData } from "../../../shared/storage/index.js";
import { getGroundLogsForUser, getGroundTargetsForUser } from "../index.js";

export default function useGroundLogs(user) {
  const snapshot = useSyncExternalStore(subscribeToData, getDataSnapshot, getDataSnapshot);
  return useMemo(() => ({
    entries: getGroundLogsForUser(user),
    targets: getGroundTargetsForUser(user),
  }), [snapshot, user]);
}
