import { initialData } from "./mockData.js";
import { removePlaintextPasswordFields } from "./privacy.js";
const subscribers = new Set();
let dataSnapshot;
const legacyDataKey = "veer-academy-data";
const activeDataKey = "veer-academy-data-v2";
const retiredCollections = new Set([
  "courses", "students", "trainers", "batches", "notices", "facilities", "grounds", "timetable",
]);

function cleanupLegacyCredentials() {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem("veer-academy-user");
    localStorage.removeItem("veer-academy-token");
  } catch (error) {
    console.error("Could not clear legacy authentication state from local storage.", error);
  }
}

cleanupLegacyCredentials();

function withoutRetiredCollections(data) {
  return Object.fromEntries(Object.entries(data || {})
    .filter(([key]) => !retiredCollections.has(key)));
}

function readActiveData() {
  const active = localStorage.getItem(activeDataKey);
  if (active) return withoutRetiredCollections(JSON.parse(active));
  const legacy = localStorage.getItem(legacyDataKey);
  return legacy ? withoutRetiredCollections(JSON.parse(legacy)) : null;
}

function notifySubscribers() {
  subscribers.forEach((subscriber) => subscriber());
}

export function readData() {
  try {
    const saved = readActiveData();
    return { ...initialData, ...(saved || {}) };
  } catch {
    return { ...initialData };
  }
}

export function getStoredValue(key) {
  return localStorage.getItem(key);
}

export function setStoredValue(key, value) {
  localStorage.setItem(key, value);
}

export function removeStoredValue(key) {
  localStorage.removeItem(key);
}

export function writeData(data) {
  const safeData = withoutRetiredCollections(removePlaintextPasswordFields(data));
  setStoredValue(activeDataKey, JSON.stringify(safeData));
  dataSnapshot = safeData;
  notifySubscribers();
}

export function getDataSnapshot() {
  if (!dataSnapshot) dataSnapshot = readData();
  return dataSnapshot;
}

export function subscribeToData(subscriber) {
  subscribers.add(subscriber);
  if (typeof window !== "undefined" && subscribers.size === 1) {
    window.addEventListener("storage", handleStorageChange);
  }
  return () => {
    subscribers.delete(subscriber);
    if (typeof window !== "undefined" && subscribers.size === 0) {
      window.removeEventListener("storage", handleStorageChange);
    }
  };
}

function handleStorageChange(event) {
  if (event.key !== activeDataKey) return;
  dataSnapshot = readData();
  notifySubscribers();
}

export function updateStoredData(update) {
  const current = readData();
  const next = update(current);
  if (next !== current) writeData(next);
  return next;
}
