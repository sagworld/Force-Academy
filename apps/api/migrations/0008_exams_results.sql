CREATE TABLE exams (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 120),
  description TEXT,
  scheduled_at TEXT NOT NULL,
  closes_at TEXT,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 600),
  status TEXT NOT NULL CHECK (status IN ('Draft', 'Scheduled', 'Closed')),
  attachment_file_id TEXT REFERENCES files(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (closes_at IS NULL OR closes_at > scheduled_at)
);

CREATE TABLE exam_batches (
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  PRIMARY KEY (exam_id, batch_id)
);

CREATE TABLE exam_questions (
  id TEXT PRIMARY KEY NOT NULL,
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 1),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
  options TEXT NOT NULL CHECK (
    json_valid(options)
    AND json_type(options) = 'array'
    AND json_array_length(options) BETWEEN 2 AND 6
  ),
  correct_index INTEGER NOT NULL CHECK (
    correct_index >= 0 AND correct_index < json_array_length(options)
  ),
  created_at TEXT NOT NULL,
  UNIQUE (exam_id, position)
);

CREATE TABLE exam_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE RESTRICT,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  started_at TEXT NOT NULL,
  deadline_at TEXT NOT NULL,
  submitted_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('InProgress', 'Submitted', 'AutoSubmitted')),
  score INTEGER CHECK (score IS NULL OR score >= 0),
  total INTEGER CHECK (total IS NULL OR total >= 0),
  violation_count INTEGER NOT NULL DEFAULT 0 CHECK (violation_count >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (exam_id, student_id),
  CHECK ((status = 'InProgress' AND submitted_at IS NULL AND score IS NULL AND total IS NULL)
    OR (status != 'InProgress' AND submitted_at IS NOT NULL AND score IS NOT NULL AND total IS NOT NULL)),
  CHECK (score IS NULL OR total IS NULL OR score <= total)
);

CREATE TABLE exam_answers (
  attempt_id TEXT NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES exam_questions(id) ON DELETE CASCADE,
  selected_index INTEGER CHECK (selected_index IS NULL OR selected_index >= 0),
  PRIMARY KEY (attempt_id, question_id)
);

CREATE TABLE results (
  id TEXT PRIMARY KEY NOT NULL,
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE RESTRICT,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  attempt_id TEXT NOT NULL UNIQUE REFERENCES exam_attempts(id) ON DELETE CASCADE,
  score INTEGER NOT NULL CHECK (score >= 0),
  total INTEGER NOT NULL CHECK (total >= 0),
  percentage REAL NOT NULL CHECK (percentage BETWEEN 0 AND 100),
  rank INTEGER NOT NULL CHECK (rank >= 1),
  percentile REAL NOT NULL CHECK (percentile BETWEEN 0 AND 100),
  label TEXT NOT NULL CHECK (label IN ('Excellent', 'Good', 'Needs improvement')),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (exam_id, student_id)
);

CREATE INDEX exams_status_idx ON exams(status);
CREATE INDEX exams_scheduled_at_idx ON exams(scheduled_at);
CREATE INDEX exams_created_by_idx ON exams(created_by);
CREATE INDEX exams_attachment_file_id_idx ON exams(attachment_file_id);
CREATE INDEX exams_archived_at_idx ON exams(archived_at);
CREATE INDEX exam_batches_batch_id_idx ON exam_batches(batch_id);
CREATE INDEX exam_questions_exam_id_idx ON exam_questions(exam_id);
CREATE INDEX exam_attempts_exam_id_idx ON exam_attempts(exam_id);
CREATE INDEX exam_attempts_student_id_idx ON exam_attempts(student_id);
CREATE INDEX exam_attempts_status_idx ON exam_attempts(status);
CREATE INDEX exam_answers_question_id_idx ON exam_answers(question_id);
CREATE INDEX results_exam_id_idx ON results(exam_id);
CREATE INDEX results_student_id_idx ON results(student_id);
CREATE INDEX results_published_at_idx ON results(published_at);
CREATE INDEX results_exam_score_idx ON results(exam_id, score DESC);
