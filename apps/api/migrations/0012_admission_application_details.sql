ALTER TABLE admissions ADD COLUMN father_name TEXT;
ALTER TABLE admissions ADD COLUMN mother_name TEXT;
ALTER TABLE admissions ADD COLUMN date_of_birth TEXT;
ALTER TABLE admissions ADD COLUMN birth_place TEXT;
ALTER TABLE admissions ADD COLUMN gender TEXT;
ALTER TABLE admissions ADD COLUMN marital_status TEXT;
ALTER TABLE admissions ADD COLUMN spouse_name TEXT;
ALTER TABLE admissions ADD COLUMN address TEXT;
ALTER TABLE admissions ADD COLUMN aadhaar_number TEXT;
ALTER TABLE admissions ADD COLUMN caste_category TEXT;
ALTER TABLE admissions ADD COLUMN caste TEXT;
ALTER TABLE admissions ADD COLUMN education TEXT;
ALTER TABLE admissions ADD COLUMN photo_file_id TEXT REFERENCES files(id) ON DELETE SET NULL;
ALTER TABLE admissions ADD COLUMN terms_accepted_at TEXT;

CREATE UNIQUE INDEX admissions_photo_file_id_unique
  ON admissions(photo_file_id);
