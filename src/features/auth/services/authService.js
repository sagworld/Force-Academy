import { getStudents } from "../../students/index.js";
import { getTrainers } from "../../trainers/index.js";
import { readData } from "../../../shared/storage/index.js";
import { updateStoredData } from "../../../shared/storage/index.js";

export async function authenticate(role, username, password) {
  if (role === "admin") {
    const data = readData();
    if (username !== "admin@veeracademy.in" || password !== (data.accounts?.adminPassword || "Admin@123")) return null;
    return { name: "Commander", email: username, role };
  }

  if (role === "teacher") {
    const trainers = await getTrainers();
    const trainer = trainers.find((item) => item.name?.trim().toLowerCase() === String(username).trim().toLowerCase());
    if (!trainer || password !== (trainer.password || trainer.name)) return null;
    return { name: trainer.name, email: trainer.email || "", role };
  }

  const students = await getStudents();
  const student = students.find((item) => String(item.prn || "").trim().toLowerCase() === String(username).trim().toLowerCase());
  if (!student || password !== (student.password || String(student.prn || ""))) return null;
  return { name: student.name, email: student.email || "", prn: student.prn, role };
}

export async function changePassword(role, username, currentPassword, nextPassword) {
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
