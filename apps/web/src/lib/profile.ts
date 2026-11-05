import type { SupabaseClient } from "@supabase/supabase-js";

import {
  parseGazeCalibration,
  type GazeCalibration,
} from "@/lib/gaze/calibrate";
import { isInterviewType, type InterviewTypeId } from "@/lib/interviewTypes";

export type Profile = {
  displayName: string | null;
  interviewTypes: InterviewTypeId[];
  cameraOnStart: boolean;
  showEyeContact: boolean;
  /** Null until the user calibrates; the default gaze thresholds apply. */
  gazeCalibration: GazeCalibration | null;
};

export const DEFAULT_PROFILE: Profile = {
  displayName: null,
  interviewTypes: [],
  cameraOnStart: false,
  showEyeContact: true,
  gazeCalibration: null,
};

// Works with both the server and browser Supabase clients.
export async function loadProfile(supabase: SupabaseClient): Promise<Profile> {
  // RLS only lets this user see their own profile row, so no filter is needed.
  const { data } = await supabase
    .from("profiles")
    .select(
      "display_name, interview_types, camera_on_start, show_eye_contact, gaze_calibration",
    )
    .maybeSingle();
  if (!data) return DEFAULT_PROFILE;

  return {
    displayName: data.display_name ?? null,
    interviewTypes: (data.interview_types ?? []).filter(isInterviewType),
    cameraOnStart: data.camera_on_start ?? DEFAULT_PROFILE.cameraOnStart,
    showEyeContact: data.show_eye_contact ?? DEFAULT_PROFILE.showEyeContact,
    gazeCalibration: parseGazeCalibration(data.gaze_calibration),
  };
}

export async function saveProfile(
  supabase: SupabaseClient,
  userId: string,
  changes: Partial<Profile>,
) {
  const row: Record<string, unknown> = {};
  if (changes.displayName !== undefined) row.display_name = changes.displayName;
  if (changes.interviewTypes !== undefined)
    row.interview_types = changes.interviewTypes;
  if (changes.cameraOnStart !== undefined)
    row.camera_on_start = changes.cameraOnStart;
  if (changes.showEyeContact !== undefined)
    row.show_eye_contact = changes.showEyeContact;
  if (changes.gazeCalibration !== undefined)
    row.gaze_calibration = changes.gazeCalibration;

  const { data, error } = await supabase
    .from("profiles")
    .update(row)
    .eq("id", userId)
    .select("id");
  if (error) throw error;
  // RLS hides a blocked update as "0 rows changed" rather than an error.
  if (!data?.length) throw new Error("Your profile couldn't be updated.");
}
