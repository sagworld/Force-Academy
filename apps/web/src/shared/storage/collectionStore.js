import { apiClient, ApiError } from "../../services/apiClient.js";
import {
  getDataSnapshot, readData, subscribeToData, updateStoredData,
} from "./index.js";
import { mockDelay } from "../utils/mockDelay.js";

const noOpSubscribe = () => () => {};
const emptySnapshot = () => null;

function recordMatchesSearch(record, search) {
  const query = String(search || "").trim().toLowerCase();
  if (!query) return true;
  return Object.entries(record).some(([key, value]) => key !== "logo" && key !== "attachment"
    && String(value ?? "").toLowerCase().includes(query))
    || record.attachment?.name?.toLowerCase().includes(query);
}

function recordMatchesFilters(record, filters) {
  return Object.entries(filters || {}).every(([key, value]) => {
    if (value === undefined || value === null || value === "" || value === "All records") return true;
    const actual = String(record[key] ?? "").toLowerCase();
    return Array.isArray(value)
      ? value.some((option) => actual === String(option).toLowerCase())
      : actual === String(value).toLowerCase();
  });
}

function normalizeApiList(response, mapper, options) {
  const records = Array.isArray(response) ? response : response?.data ?? response?.items;
  if (!Array.isArray(records)) {
    throw new ApiError("The list response must contain an array.", {
      code: "INVALID_RESPONSE",
      details: response,
    });
  }
  const page = Number(response?.meta?.page ?? options.page) || 1;
  const pageSize = Number(response?.meta?.pageSize ?? options.pageSize) || records.length;
  return {
    data: records.map(mapper.fromApi),
    total: Number(response?.meta?.total ?? response?.total ?? records.length),
    page,
    pageSize,
    unfilteredData: Array.isArray(response?.unfilteredData)
      ? response.unfilteredData.map(mapper.fromApi)
      : null,
    summary: response?.summary ?? null,
  };
}

function queryString(options) {
  const params = new URLSearchParams();
  ["search", "page", "pageSize", "includeArchived"].forEach((key) => {
    if (options[key] !== undefined && options[key] !== null && options[key] !== "") {
      params.set(key, String(options[key]));
    }
  });
  if (options.sort) {
    params.set("sort", String(options.sort));
  } else if (options.sortBy) {
    params.set("sort", `${options.sortBy}:${options.sortDirection === "desc" ? "desc" : "asc"}`);
  }
  const filters = { ...(options.filters || {}) };
  if (options.filter && options.filter !== "All records") filters.status = options.filter;
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "" && value !== "All records") {
      params.set(key, String(value));
    }
  });
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function createCollectionService(collectionName, selectForUser, {
  mapper = {
    fromApi: (record) => ({ ...record }),
    fromStored: (record) => ({ ...record }),
    toApi: (record) => ({ ...record }),
    toStored: (record) => ({ ...record }),
  },
  useMock = true,
  endpoint = collectionName,
} = {}) {
  async function list(options = {}) {
    if (!options.user) return { data: [], total: 0, page: 1, pageSize: 0, unfilteredData: [], summary: null };
    if (!useMock) {
      const response = await apiClient.get(`${endpoint}${queryString(options)}`);
      return normalizeApiList(response, mapper, options);
    }

    await mockDelay();
    const data = readData();
    const storedRecords = selectForUser
      ? selectForUser(options.user, data)
      : Array.isArray(data[collectionName]) ? data[collectionName] : [];
    const unfilteredData = storedRecords.map(mapper.fromStored);
    let records = unfilteredData
      .filter((record) => recordMatchesSearch(record, options.search))
      .filter((record) => recordMatchesFilters(record, {
        ...(options.filters || {}),
        ...(options.filter && options.filter !== "All records" ? { status: options.filter } : {}),
      }));

    if (options.sortBy) {
      const direction = options.sortDirection === "desc" ? -1 : 1;
      records = [...records].sort((left, right) =>
        String(left[options.sortBy] ?? "").localeCompare(String(right[options.sortBy] ?? "")) * direction);
    }

    const total = records.length;
    const page = Math.max(1, Number(options.page) || 1);
    const pageSize = Math.max(1, Number(options.pageSize) || total || 1);
    if (options.page !== undefined || options.pageSize !== undefined) {
      const start = (page - 1) * pageSize;
      records = records.slice(start, start + pageSize);
    }
    return { data: records, total, page, pageSize, unfilteredData, summary: null };
  }

  async function getAll(user) {
    return (await list({ user })).data;
  }

  async function getForUser(user) {
    return (await list({ user })).data;
  }

  async function getById(id, { user } = {}) {
    if (!user) return null;
    if (!useMock) {
      const response = await apiClient.get(`${endpoint}/${encodeURIComponent(id)}`);
      const record = response?.data ?? response;
      return record ? mapper.fromApi(record) : null;
    }
    return (await list({ user })).data.find((record) => record.id === id) || null;
  }

  async function create(record, options = {}) {
    if (!useMock) {
      const suffix = options.force ? "?force=true" : "";
      const response = await apiClient.post(`${endpoint}${suffix}`, mapper.toApi(record));
      return mapper.fromApi(response?.data ?? response);
    }
    await mockDelay();
    let created;
    updateStoredData((data) => {
      const saved = mapper.toStored({
        ...record,
        id: record.id || `${collectionName}-${Date.now()}`,
      });
      created = mapper.fromStored(saved);
      return {
        ...data,
        [collectionName]: [saved, ...(Array.isArray(data[collectionName]) ? data[collectionName] : [])],
      };
    });
    return created;
  }

  async function update(id, patch, options = {}) {
    if (!useMock) {
      const suffix = options.force ? "?force=true" : "";
      const toPayload = mapper.toUpdateApi || mapper.toApi;
      const response = await apiClient.put(`${endpoint}/${encodeURIComponent(id)}${suffix}`, toPayload(patch));
      return mapper.fromApi(response?.data ?? response);
    }
    await mockDelay();
    let updated = null;
    updateStoredData((data) => {
      const records = Array.isArray(data[collectionName]) ? data[collectionName] : [];
      const existing = records.find((record) => record.id === id);
      if (!existing) throw new Error(`Record not found in ${collectionName}: ${id}`);
      const saved = mapper.toStored({ ...mapper.fromStored(existing), ...patch, id });
      updated = mapper.fromStored(saved);
      return {
        ...data,
        [collectionName]: records.map((record) => record.id === id ? saved : record),
      };
    });
    return updated;
  }

  async function remove(id) {
    if (!useMock) {
      await apiClient.delete(`${endpoint}/${encodeURIComponent(id)}`);
      return true;
    }
    await mockDelay();
    let removed = false;
    updateStoredData((data) => {
      const records = Array.isArray(data[collectionName]) ? data[collectionName] : [];
      removed = records.some((record) => record.id === id);
      return {
        ...data,
        [collectionName]: records.filter((record) => record.id !== id),
      };
    });
    return removed;
  }

  async function restore(id) {
    if (!useMock) {
      const response = await apiClient.post(`${endpoint}/${encodeURIComponent(id)}/restore`);
      return mapper.fromApi(response?.data ?? response);
    }
    throw new Error(`Restore is not supported for mock collection ${collectionName}.`);
  }

  async function resetPassword(id) {
    if (!useMock) {
      return apiClient.post(`${endpoint}/${encodeURIComponent(id)}/reset-password`);
    }
    throw new Error(`Password reset is not supported for mock collection ${collectionName}.`);
  }

  return {
    list,
    getAll,
    getForUser,
    getById,
    create,
    update,
    remove,
    restore,
    resetPassword,
    subscribe: useMock ? subscribeToData : noOpSubscribe,
    getSnapshot: useMock ? getDataSnapshot : emptySnapshot,
  };
}
