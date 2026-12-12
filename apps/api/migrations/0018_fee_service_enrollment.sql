CREATE TABLE fee_service_rates (
  service TEXT PRIMARY KEY NOT NULL CHECK (service IN ('mess', 'hostel')),
  monthly_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (monthly_amount_paise >= 0),
  updated_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL
);
INSERT INTO fee_service_rates (service, monthly_amount_paise, updated_at)
VALUES ('mess', 0, CURRENT_TIMESTAMP), ('hostel', 0, CURRENT_TIMESTAMP);

CREATE TABLE student_fee_services (
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  service TEXT NOT NULL CHECK (service IN ('mess', 'hostel')),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  monthly_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (monthly_amount_paise >= 0),
  updated_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (student_id, service)
);
CREATE INDEX student_fee_services_enabled_idx ON student_fee_services(service, enabled);

INSERT INTO fee_charges
  (id, student_id, category, description, amount_paise, created_by, created_at, updated_at)
SELECT 'legacy-' || fp.student_id, fp.student_id, 'legacy', 'Existing fee plan',
  fp.total_paise, fp.updated_by, fp.created_at, fp.updated_at
FROM fee_plans AS fp
WHERE fp.total_paise > 0
  AND NOT EXISTS (
    SELECT 1 FROM fee_charges AS charge
    WHERE charge.student_id = fp.student_id AND charge.status = 'Active'
  );

UPDATE fee_plans
SET total_paise = (
  SELECT COALESCE(SUM(amount_paise), 0)
  FROM fee_charges
  WHERE fee_charges.student_id = fee_plans.student_id AND status = 'Active'
)
WHERE EXISTS (
  SELECT 1 FROM fee_charges
  WHERE fee_charges.student_id = fee_plans.student_id AND status = 'Active'
);
