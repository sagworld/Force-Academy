CREATE TABLE student_selections (
  id TEXT PRIMARY KEY NOT NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  post TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX student_selections_student_post_unique
  ON student_selections(student_id, lower(post));
CREATE INDEX student_selections_created_at_idx
  ON student_selections(created_at DESC, id ASC);
