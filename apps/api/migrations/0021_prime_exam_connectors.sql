ALTER TABLE users
ADD COLUMN portal_type TEXT NOT NULL DEFAULT 'academy'
  CHECK (portal_type IN ('academy', 'prime'));

CREATE TABLE prime_academies (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  base_url TEXT NOT NULL,
  token_ciphertext TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX prime_academies_active_idx ON prime_academies(active);

CREATE TABLE prime_exams (
  id TEXT PRIMARY KEY NOT NULL,
  academy_id TEXT NOT NULL REFERENCES prime_academies(id) ON DELETE RESTRICT,
  external_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  status TEXT NOT NULL CHECK (
    status IN ('SendFailed', 'PendingApproval', 'Approved', 'Rejected')
  ),
  remote_exam_id TEXT,
  last_error TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX prime_exams_academy_created_idx ON prime_exams(academy_id, created_at DESC);
CREATE INDEX prime_exams_status_idx ON prime_exams(status);

CREATE TABLE exam_approval_requests (
  exam_id TEXT PRIMARY KEY NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  external_id TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  decision_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX exam_approval_requests_status_created_idx
  ON exam_approval_requests(status, created_at);

INSERT INTO users (
  id, role, login_id, name, password_hash, must_change_password, status,
  student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at,
  portal_type
)
VALUES (
  'usr-prime-connector', 'admin', 'prime-connector@invalid.local',
  'Prime exam connector',
  'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  0, 'disabled', NULL, NULL, 0, NULL,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'academy'
);
