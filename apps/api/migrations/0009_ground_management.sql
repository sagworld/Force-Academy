CREATE TABLE ground_logs (
  id TEXT PRIMARY KEY NOT NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  date TEXT NOT NULL,
  runs TEXT NOT NULL CHECK (json_valid(runs) AND json_type(runs) = 'array'),
  shot_put TEXT NOT NULL CHECK (json_valid(shot_put) AND json_type(shot_put) = 'array'),
  other TEXT NOT NULL CHECK (json_valid(other) AND json_type(other) = 'array'),
  notes TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (student_id, date)
);

CREATE INDEX ground_logs_batch_date_idx ON ground_logs(batch_id, date);
CREATE INDEX ground_logs_student_date_idx ON ground_logs(student_id, date);

CREATE TABLE ground_targets (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  run100m_max_s REAL CHECK (run100m_max_s IS NULL OR run100m_max_s > 0),
  run1600m_max_s REAL CHECK (run1600m_max_s IS NULL OR run1600m_max_s > 0),
  shot_put_min_m REAL CHECK (shot_put_min_m IS NULL OR shot_put_min_m > 0),
  updated_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  updated_at TEXT
);

INSERT INTO ground_targets (id, run100m_max_s, run1600m_max_s, shot_put_min_m, updated_by, updated_at)
VALUES (1, NULL, NULL, NULL, NULL, NULL);
