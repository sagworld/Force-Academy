CREATE TABLE fee_plan_defaults (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  other_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (other_fee_paise >= 0),
  updated_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL
);

INSERT INTO fee_plan_defaults (id, other_fee_paise, updated_at)
VALUES (1, 0, CURRENT_TIMESTAMP);
