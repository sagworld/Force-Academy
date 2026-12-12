UPDATE academy_profile
SET academy_code = substr(academy_code, 1, 12)
WHERE length(academy_code) > 12;
