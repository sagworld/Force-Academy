CREATE TABLE attendance (
  id TEXT PRIMARY KEY NOT NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Late', 'Leave')),
  marked_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  marked_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX attendance_student_date_unique ON attendance(student_id, date);
CREATE INDEX attendance_batch_date_idx ON attendance(batch_id, date);
CREATE INDEX attendance_student_date_idx ON attendance(student_id, date);
