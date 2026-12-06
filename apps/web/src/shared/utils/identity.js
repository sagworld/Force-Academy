export function findStudentForUser(students, user) {
  if (!user) return null;
  if (user.studentId) {
    return students.find((student) => student.id === user.studentId) || null;
  }
  const username = String(user.name || "").trim().toLowerCase();
  const email = String(user.email || "").trim().toLowerCase();
  const prn = String(user.prn || "").trim().toLowerCase();
  return students.find((student) =>
    (email && String(student.email || "").trim().toLowerCase() === email)
    || (prn && String(student.prn || "").trim().toLowerCase() === prn)
    || (username && String(student.name || "").trim().toLowerCase() === username),
  ) || null;
}

export function recordBelongsToStudent(record, student) {
  if (!student) return false;
  return record.studentId
    ? record.studentId === student.id
    : String(record.name || "").trim().toLowerCase() === String(student.name || "").trim().toLowerCase();
}
