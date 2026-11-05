-- Eye contact calibration from the settings page: the user's own head pose and
-- iris position when looking at their camera, as
-- { center: { yaw, pitch, irisX, irisY }, calibratedAt }. Null means the app's
-- default thresholds are used. Safe to re-run.

alter table public.profiles
  add column if not exists gaze_calibration jsonb;
