import { initialData } from "./mockData.js";
import { normalizePrns } from "../utils/prnUtils.js";
export function readData() {
  try {
    const saved = getStoredValue("veer-academy-data");
    const data = normalizePrns(saved ? { ...initialData, ...JSON.parse(saved) } : initialData);
    const approvedApplications = (data.admissions || []).filter((application) => application.status === "Approved");
    if (!approvedApplications.length) return data;
    const studentMatches = (student, application) =>
      (student.prn && application.prn && student.prn === application.prn)
      || (student.name?.trim().toLowerCase() === application.name?.trim().toLowerCase()
        && String(student.phone || "").replace(/\D/g, "") === String(application.phone || "").replace(/\D/g, ""));
    const migratedStudents = approvedApplications.reduce((students, application) => {
      const existing = students.find((student) => studentMatches(student, application));
      if (existing) return students.map((student) => student === existing ? { ...student, ...application, id: student.id, batch: student.batch || "", status: "Active" } : student);
      const matchingBatch = (data.batches || []).find((batch) => batch.name === application.batch && batch.course === application.course)
        || (data.batches || []).find((batch) => batch.course === application.course);
      return [{ ...application, id: `STU-${Date.now().toString().slice(-4)}-${students.length}`, batch: application.batch || matchingBatch?.name || "", attendance: "0%", status: "Active" }, ...students];
    }, data.students || []);
    const migratedFees = { ...(data.studentFees || {}) };
    approvedApplications.forEach((application) => {
      if (!Number.isFinite(Number(application.courseFee)) || Number(application.courseFee) <= 0) return;
      const student = migratedStudents.find((item) => studentMatches(item, application));
      if (student) migratedFees[student.id] = Number(application.courseFee);
    });
    return {
      ...data,
      admissions: (data.admissions || []).filter((application) => application.status !== "Approved"),
      students: migratedStudents,
      studentFees: migratedFees,
    };
  } catch {
    return normalizePrns(initialData);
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
  setStoredValue("veer-academy-data", JSON.stringify(data));
}

export function updateStoredData(update) {
  const next = update(readData());
  writeData(next);
  return next;
}
