-- Condensed resume profile from the API's Llama analysis: summary, skills, education,
-- and experiences tagged by competency. Post-interview feedback reads it to suggest
-- experiences that fit a question better. Null for resumes uploaded before this
-- existed (re-uploading fills it in) or when the model's reply couldn't be used.
-- Safe to re-run.

alter table public.resumes
  add column if not exists profile jsonb;
