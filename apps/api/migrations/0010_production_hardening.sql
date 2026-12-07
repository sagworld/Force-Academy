CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL CHECK (count > 0)
);

CREATE INDEX rate_limits_window_start_idx ON rate_limits(window_start);
CREATE INDEX attendance_date_id_idx ON attendance(date, id);
CREATE INDEX payments_created_at_id_idx ON payments(created_at DESC, id ASC);
