CREATE TABLE payments (
  id TEXT PRIMARY KEY NOT NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  receipt_no TEXT UNIQUE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL CHECK (status IN ('Paid', 'Pending', 'Overdue', 'Void')),
  paid_on TEXT,
  due_on TEXT,
  method TEXT NOT NULL CHECK (method IN ('Cash', 'UPI', 'Card', 'Bank', 'Cheque', 'Other')),
  reference TEXT,
  description TEXT NOT NULL,
  balance_after_paise INTEGER CHECK (balance_after_paise IS NULL OR balance_after_paise >= 0),
  overpaid_paise INTEGER NOT NULL DEFAULT 0 CHECK (overpaid_paise >= 0),
  idempotency_key TEXT UNIQUE,
  void_reason TEXT,
  voided_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  voided_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (status != 'Paid' OR (receipt_no IS NOT NULL AND paid_on IS NOT NULL)),
  CHECK (status NOT IN ('Pending', 'Overdue') OR (receipt_no IS NULL AND paid_on IS NULL)),
  CHECK (status != 'Void' OR (void_reason IS NOT NULL AND voided_by IS NOT NULL AND voided_at IS NOT NULL))
);

CREATE INDEX payments_student_id_idx ON payments(student_id);
CREATE INDEX payments_status_idx ON payments(status);
CREATE INDEX payments_paid_on_idx ON payments(paid_on);
