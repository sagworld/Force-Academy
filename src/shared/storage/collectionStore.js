import { getDataSnapshot, readData, updateStoredData } from "./index.js";

export function createCollectionService(collectionName, selectForUser) {
  function getAllSync() {
    const data = getDataSnapshot();
    return Array.isArray(data[collectionName]) ? data[collectionName] : [];
  }

  function getForUserSync(user) {
    if (!selectForUser) return getAllSync();
    return selectForUser(user, getDataSnapshot());
  }

  async function getAll() {
    const data = readData();
    return Array.isArray(data[collectionName]) ? data[collectionName] : [];
  }

  return {
    getAllSync,
    getForUserSync,
    async getForUser(user) {
      return getForUserSync(user);
    },
    async getById(id) {
      return (await getAll()).find((record) => record.id === id) || null;
    },
    getAll,
    async create(record) {
      const created = { ...record, id: record.id || `${collectionName}-${Date.now()}` };
      updateStoredData((data) => ({
        ...data,
        [collectionName]: [created, ...(Array.isArray(data[collectionName]) ? data[collectionName] : [])],
      }));
      return created;
    },
    async update(id, patch) {
      let updated = null;
      updateStoredData((data) => {
        const records = Array.isArray(data[collectionName]) ? data[collectionName] : [];
        updated = records.find((record) => record.id === id) || null;
        if (!updated) throw new Error(`Record not found in ${collectionName}: ${id}`);
        updated = { ...updated, ...patch, id };
        return {
          ...data,
          [collectionName]: records.map((record) => record.id === id ? updated : record),
        };
      });
      return updated;
    },
    async remove(id) {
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
    },
  };
}
