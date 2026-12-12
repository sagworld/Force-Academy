ALTER TABLE academy_profile
  ADD COLUMN academy_code TEXT NOT NULL DEFAULT '';

UPDATE academy_profile
SET academy_code = 'ACA-' || lower(hex(randomblob(16)))
WHERE academy_code = '';

CREATE UNIQUE INDEX academy_profile_academy_code_unique
  ON academy_profile(academy_code);
