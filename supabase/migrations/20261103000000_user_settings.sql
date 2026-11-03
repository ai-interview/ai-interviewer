-- Settings page: saved interview interests, practice preferences, and resume
-- management. Safe to re-run. Apply in the Supabase SQL editor (or `supabase db push`).

alter table public.profiles
  add column if not exists interview_types text[] not null default '{}',
  add column if not exists camera_on_start boolean not null default false,
  add column if not exists show_eye_contact boolean not null default true;

alter table public.resumes
  add column if not exists created_at timestamptz not null default now();

-- Users can rename themselves and change their preferences.
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Users can remove (or replace) their resume.
drop policy if exists "Users can delete their own resumes" on public.resumes;
create policy "Users can delete their own resumes"
  on public.resumes for delete
  using (auth.uid() = user_id);

-- Resume files live under resumes/<user id>/..., so the first folder is the owner.
drop policy if exists "Users can read their own resume files" on storage.objects;
create policy "Users can read their own resume files"
  on storage.objects for select
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can delete their own resume files" on storage.objects;
create policy "Users can delete their own resume files"
  on storage.objects for delete
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
