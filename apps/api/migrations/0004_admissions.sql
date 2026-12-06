CREATE TABLE admissions (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  parent_phone TEXT,
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
  course_fee_paise INTEGER,
  status TEXT NOT NULL DEFAULT 'New'
    CHECK (status IN ('New', 'Reviewing', 'Approved', 'Not Approved')),
  applied_on TEXT NOT NULL,
  student_id TEXT REFERENCES students(id) ON DELETE SET NULL,
  decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  decided_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (course_fee_paise IS NULL OR course_fee_paise >= 0)
);
CREATE INDEX admissions_status_idx ON admissions(status);
CREATE INDEX admissions_student_id_idx ON admissions(student_id);
CREATE INDEX admissions_course_id_idx ON admissions(course_id);
CREATE INDEX admissions_batch_id_idx ON admissions(batch_id);

CREATE TABLE fee_plans (
  student_id TEXT PRIMARY KEY NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  updated_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO counters (key, value) VALUES ('adm', 0)
ON CONFLICT(key) DO NOTHING;
