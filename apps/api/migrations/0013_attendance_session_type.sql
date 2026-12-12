CREATE TABLE attendance_new (
  id TEXT PRIMARY KEY NOT NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  batch_id TEXT REFERENCES batches(id) ON DELETE RESTRICT,
  session_type TEXT NOT NULL DEFAULT 'academy' CHECK (session_type IN ('academy', 'ground')),
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Late', 'Leave')),
  marked_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  marked_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO attendance_new (
  id, student_id, batch_id, session_type, date, status, marked_by, marked_at, created_at, updated_at
)
SELECT id, student_id, batch_id, 'academy', date, status, marked_by, marked_at, created_at, updated_at
FROM attendance;

DROP TABLE attendance;
ALTER TABLE attendance_new RENAME TO attendance;

CREATE UNIQUE INDEX attendance_student_date_session_unique ON attendance(student_id, date, session_type);
CREATE INDEX attendance_batch_date_idx ON attendance(batch_id, date);
CREATE INDEX attendance_student_date_idx ON attendance(student_id, date);
CREATE INDEX attendance_date_id_idx ON attendance(date, id);
CREATE INDEX attendance_session_date_idx ON attendance(session_type, date);
