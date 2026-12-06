import { apiClient } from "../../../services/apiClient.js";
import { groundLogMapper, groundTargetsMapper } from "../mappers/groundMapper.js";

export const USE_MOCK = false;

async function getGroundLogsForUser(user, filters = {}) {
  if (!user) return [];
  const entries = [];
  let page = 1;
  let total = Infinity;
  const search = new URLSearchParams(filters);
  while (entries.length < total) {
    search.set("page", String(page));
    search.set("pageSize", "100");
    const response = await apiClient.get(`ground/logs?${search}`);
    const records = response?.data;
    if (!Array.isArray(records)) throw new Error("Ground logs response did not contain a data array.");
    entries.push(...records.map(groundLogMapper.fromApi));
    total = Number(response?.meta?.total ?? entries.length);
    if (records.length === 0) break;
    page += 1;
  }
  return entries;
}

async function getGroundTargetsForUser(user) {
  if (!user) return {};
  const response = await apiClient.get("ground/targets");
  return groundTargetsMapper.fromApi(response?.data ?? response);
}

async function saveGroundLog(entry) {
  const response = await apiClient.put("ground/logs", groundLogMapper.toApi(entry));
  return groundLogMapper.fromApi(response?.data ?? response);
}

async function saveGroundTargets(targets) {
  const response = await apiClient.put("ground/targets", groundTargetsMapper.toApi(targets));
  return groundTargetsMapper.fromApi(response?.data ?? response);
}

async function getGroundComparison(batchId, date) {
  const response = await apiClient.get(
    `ground/logs/compare?batchId=${encodeURIComponent(batchId)}&date=${encodeURIComponent(date)}`,
  );
  const records = response?.data;
  if (!Array.isArray(records)) throw new Error("Ground comparison response did not contain a data array.");
  return records.map((record) => ({
    ...record,
    log: record.log ? groundLogMapper.fromApi(record.log) : null,
  }));
}

export const groundLogService = {
  getGroundLogs: getGroundLogsForUser,
  getGroundLogsForUser,
  getGroundTargets: getGroundTargetsForUser,
  getGroundTargetsForUser,
  getGroundComparison,
  saveGroundLog,
  saveGroundTargets,
};

export {
  getGroundLogsForUser as getGroundLogs,
  getGroundLogsForUser,
  getGroundTargetsForUser as getGroundTargets,
  getGroundTargetsForUser,
  getGroundComparison,
  saveGroundLog,
  saveGroundTargets,
};
