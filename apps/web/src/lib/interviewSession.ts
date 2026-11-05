import type { Feedback } from "@/lib/api";
import type { GazeTrack } from "@/lib/gaze/summarize";
import type { InterviewTypeId } from "@/lib/interviewTypes";

/**
 * A finished interview, handed from the interview room to the completion page
 * through sessionStorage. Gaze numbers stay on this device, and the tab keeps
 * the result across a refresh without a database round trip.
 */
export type CompletedInterview = {
  interviewType: InterviewTypeId;
  questionId: string;
  transcript: string;
  durationSec: number;
  /** Null when the camera wasn't used (or tracked too briefly to report). */
  gazeTrack: GazeTrack | null;
  eyeContactEnabled: boolean;
  /** Cached once fetched, so a refresh doesn't rerun the model. */
  feedback?: Feedback;
};

const KEY = "completed-interview";

export function saveCompletedInterview(interview: CompletedInterview) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(interview));
  } catch {
    // Storage can be full or blocked; the completion page explains it's missing.
  }
}

// Parsed once per stored value, so repeated reads return the same object
// (useSyncExternalStore requires a stable snapshot).
let cache: { raw: string | null; value: CompletedInterview | null } | null =
  null;

export function loadCompletedInterview(): CompletedInterview | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (cache?.raw !== raw) {
    let value: CompletedInterview | null = null;
    try {
      value = raw ? (JSON.parse(raw) as CompletedInterview) : null;
    } catch {
      // A corrupt entry reads as no interview.
    }
    cache = { raw, value };
  }
  return cache.value;
}
