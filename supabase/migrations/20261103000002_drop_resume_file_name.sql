-- The original file name was only shown on the settings page, which now just says
-- "Your resume". Databases that ran the earlier settings migration still have the
-- column. Safe to re-run.

alter table public.resumes
  drop column if exists file_name;
