UPDATE academy_profile
SET academy_code = upper(substr(academy_code, 5, 16))
WHERE academy_code LIKE 'ACA-%';
