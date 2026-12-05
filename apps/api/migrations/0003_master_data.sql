CREATE TABLE courses (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  default_fee_paise INTEGER,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (default_fee_paise IS NULL OR default_fee_paise >= 0)
);
CREATE UNIQUE INDEX courses_name_nocase_unique ON courses(lower(name));
CREATE INDEX courses_status_idx ON courses(status);
CREATE INDEX courses_archived_at_idx ON courses(archived_at);

CREATE TABLE trainers (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  specialization TEXT NOT NULL,
  role_title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'On duty' CHECK (status IN ('On duty', 'On leave')),
  color TEXT NOT NULL,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX trainers_email_idx ON trainers(email);
CREATE INDEX trainers_name_idx ON trainers(name);
CREATE INDEX trainers_status_idx ON trainers(status);
CREATE INDEX trainers_archived_at_idx ON trainers(archived_at);

CREATE TABLE batches (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  trainer_id TEXT REFERENCES trainers(id) ON DELETE SET NULL,
  schedule_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'In progress' CHECK (status IN ('In progress', 'Completed')),
  fee_paise INTEGER,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (fee_paise IS NULL OR fee_paise >= 0)
);
CREATE UNIQUE INDEX batches_name_active_unique
  ON batches(lower(name)) WHERE archived_at IS NULL;
CREATE INDEX batches_course_id_idx ON batches(course_id);
CREATE INDEX batches_trainer_id_idx ON batches(trainer_id);
CREATE INDEX batches_status_idx ON batches(status);
CREATE INDEX batches_archived_at_idx ON batches(archived_at);

CREATE TABLE students (
  id TEXT PRIMARY KEY NOT NULL,
  prn TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL,
  parent_phone TEXT,
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  photo_file_id TEXT,
  joined_on TEXT NOT NULL,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX students_prn_unique ON students(lower(prn));
CREATE INDEX students_name_idx ON students(name);
CREATE INDEX students_email_idx ON students(email);
CREATE INDEX students_course_id_idx ON students(course_id);
CREATE INDEX students_batch_id_idx ON students(batch_id);
CREATE INDEX students_status_idx ON students(status);
CREATE INDEX students_joined_on_idx ON students(joined_on);
CREATE INDEX students_archived_at_idx ON students(archived_at);

CREATE TABLE notices (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  audience_type TEXT NOT NULL CHECK (audience_type IN ('all', 'batch')),
  batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Published', 'Draft')),
  published_on TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (audience_type = 'all' AND batch_id IS NULL) OR
    (audience_type = 'batch' AND batch_id IS NOT NULL)
  )
);
CREATE INDEX notices_batch_id_idx ON notices(batch_id);
CREATE INDEX notices_audience_type_idx ON notices(audience_type);
CREATE INDEX notices_status_idx ON notices(status);
CREATE INDEX notices_published_on_idx ON notices(published_on);
CREATE INDEX notices_created_by_idx ON notices(created_by);

CREATE TABLE facilities (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  schedule_text TEXT NOT NULL,
  capacity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'In use')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX facilities_name_idx ON facilities(name);
CREATE INDEX facilities_type_idx ON facilities(type);
CREATE INDEX facilities_status_idx ON facilities(status);

CREATE TABLE timetable_entries (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  activity_type TEXT NOT NULL,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  trainer_id TEXT REFERENCES trainers(id) ON DELETE SET NULL,
  day_of_week TEXT NOT NULL
    CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (length(start_time) = 5 AND start_time GLOB '[0-2][0-9]:[0-5][0-9]' AND CAST(substr(start_time, 1, 2) AS INTEGER) < 24),
  CHECK (length(end_time) = 5 AND end_time GLOB '[0-2][0-9]:[0-5][0-9]' AND CAST(substr(end_time, 1, 2) AS INTEGER) < 24),
  CHECK (start_time < end_time)
);
CREATE INDEX timetable_entries_batch_id_idx ON timetable_entries(batch_id);
CREATE INDEX timetable_entries_trainer_id_idx ON timetable_entries(trainer_id);
CREATE INDEX timetable_entries_day_of_week_idx ON timetable_entries(day_of_week);
CREATE INDEX timetable_entries_status_idx ON timetable_entries(status);

INSERT INTO counters (key, value) VALUES ('prn', 0)
ON CONFLICT(key) DO NOTHING;
