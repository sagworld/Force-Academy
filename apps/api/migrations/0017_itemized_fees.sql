CREATE TABLE fee_defaults (
  id TEXT PRIMARY KEY NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('course', 'batch')),
  scope_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('course', 'mess', 'hostel')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  updated_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (scope_type, scope_id, category)
);

CREATE TABLE fee_charges (
  id TEXT PRIMARY KEY NOT NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('course', 'mess', 'hostel', 'books', 'kit', 'other', 'legacy')),
  description TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  period_key TEXT,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Void')),
  voided_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  voided_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (status != 'Void' OR (voided_by IS NOT NULL AND voided_at IS NOT NULL))
);

CREATE UNIQUE INDEX fee_charges_period_unique
  ON fee_charges(student_id, category, period_key)
  WHERE status = 'Active' AND period_key IS NOT NULL;
CREATE INDEX fee_charges_student_status_idx ON fee_charges(student_id, status);
CREATE INDEX fee_charges_period_idx ON fee_charges(period_key);

INSERT INTO fee_charges
  (id, student_id, category, description, amount_paise, created_by, created_at, updated_at)
SELECT 'legacy-' || student_id, student_id, 'legacy', 'Existing fee plan',
  total_paise, updated_by, created_at, updated_at
FROM fee_plans
WHERE total_paise > 0;
