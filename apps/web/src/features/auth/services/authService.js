import { getStudents } from "../../students/index.js";
import { getTrainers } from "../../trainers/index.js";
import {
  getStoredValue, readData, removeStoredValue, setStoredValue, updateStoredData,
} from "../../../shared/storage/index.js";
import { apiClient } from "../../../services/apiClient.js";
import { authMapper } from "../mappers/authMapper.js";
import { mockDelay } from "../../../shared/utils/mockDelay.js";

export const USE_MOCK = true;

export async function authenticate(role, username, password) {
  if (!USE_MOCK) {
    const response = await apiClient.post("auth/login", { role, username, password });
    const user = authMapper.fromApi(response?.user ?? response?.data ?? response);
    if (response?.token) setStoredValue("veer-academy-token", response.token);
    return user;
  }
  await mockDelay();
  if (role === "admin") {
    const data = readData();
    if (username !== "admin@veeracademy.in" || password !== (data.accounts?.adminPassword || "Admin@123")) return null;
    return { name: "Commander", email: username, role };
  }

  if (role === "teacher") {
    const trainers = await getTrainers({ role: "admin" });
    const trainer = trainers.find((item) => item.name?.trim().toLowerCase() === String(username).trim().toLowerCase());
    if (!trainer || password !== (trainer.password || trainer.name)) return null;
    return { name: trainer.name, email: trainer.email || "", role };
  }

  const students = await getStudents({ role: "admin" });
  const student = students.find((item) => String(item.prn || "").trim().toLowerCase() === String(username).trim().toLowerCase());
  if (!student || password !== (student.password || String(student.prn || ""))) return null;
  return { name: student.name, email: student.email || "", prn: student.prn, role };
}

export async function clearAuthToken() {
  removeStoredValue("veer-academy-token");
}

export async function getPersistedUser() {
  const serializedUser = getStoredValue("veer-academy-user");
  if (!serializedUser) return null;
  try {
    return authMapper.fromStored(JSON.parse(serializedUser));
  } catch (error) {
    throw new Error("Could not read the persisted user session.", { cause: error });
  }
}

export async function persistUser(user) {
  setStoredValue("veer-academy-user", JSON.stringify(authMapper.toStored(user)));
}

export async function clearPersistedUser() {
  removeStoredValue("veer-academy-user");
  await clearAuthToken();
}

export async function changePassword(role, username, currentPassword, nextPassword) {
  if (!USE_MOCK) {
    await apiClient.post("auth/change-password", { role, username, currentPassword, nextPassword });
    return true;
  }
  await mockDelay();
  let changed = false;
  updateStoredData((data) => {
    if (role === "admin") {
      if ((data.accounts?.adminPassword || "Admin@123") !== currentPassword) return data;
      changed = true;
      return {
        ...data,
        accounts: { ...data.accounts, adminPassword: nextPassword },
      };
    }

    if (role === "teacher") {
      const trainer = (data.trainers || []).find((item) =>
        item.name?.trim().toLowerCase() === String(username).trim().toLowerCase(),
      );
      if (!trainer || currentPassword !== (trainer.password || trainer.name)) return data;
      changed = true;
      return {
        ...data,
        trainers: data.trainers.map((item) => item.id === trainer.id
          ? { ...item, password: nextPassword }
          : item),
      };
    }

    const student = (data.students || []).find((item) =>
      String(item.prn || "").trim().toLowerCase() === String(username).trim().toLowerCase(),
    );
    if (!student || currentPassword !== (student.password || String(student.prn || ""))) return data;
    changed = true;
    return {
      ...data,
      students: data.students.map((item) => item.id === student.id
        ? { ...item, password: nextPassword }
        : item),
    };
  });
  return changed;
}
