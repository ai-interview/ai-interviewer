import { isInterviewMode, isInterviewType } from "./interviewTypes";
import type { Feedback } from "@/lib/api";
import type { GazeTrack } from "@/lib/gaze/summarize";
import type { InterviewMode, InterviewTypeId } from "@/lib/interviewTypes";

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

/** V2 is independent of the legacy completion UI until stages 4–5. */
export type InterviewTurn = {
  id: string;
  kind: "question" | "followup";
  parentQuestionId: string;
  question: string;
  competencies: string[];
  transcript: string;
  durationSec: number;
  gazeTrack: GazeTrack | null;
  star: Record<
    "situation" | "task" | "action" | "result",
    "clear" | "partial" | "missing"
  > | null;
};
export type InterviewSession = {
  version: 2;
  id: string;
  interviewType: InterviewTypeId;
  mode: InterviewMode;
  status: "active" | "completed";
  askedQuestionIds: string[];
  turns: InterviewTurn[];
  eyeContactEnabled: boolean;
  feedback: Record<string, Feedback>;
};

export function groupTurns(session: InterviewSession) {
  return session.turns
    .filter((turn) => turn.kind === "question")
    .map((parent) => ({
      parent,
      followups: session.turns.filter(
        (turn) =>
          turn.kind === "followup" &&
          turn.parentQuestionId === parent.parentQuestionId,
      ),
    }));
}

const SESSION_KEY = "interview-session-v2";
export function saveInterviewSession(session: InterviewSession): boolean {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}
export function loadInterviewSession(): InterviewSession | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null");
    if (
      !value ||
      value.version !== 2 ||
      !isInterviewType(value.interviewType) ||
      typeof value.eyeContactEnabled !== "boolean" ||
      !value.feedback ||
      typeof value.feedback !== "object" ||
      Array.isArray(value.feedback) ||
      typeof value.id !== "string" ||
      !Array.isArray(value.turns) ||
      !Array.isArray(value.askedQuestionIds) ||
      !["active", "completed"].includes(value.status)
    )
      return null;
    if (
      !value.turns.every(
        (t: InterviewTurn) =>
          t &&
          typeof t.id === "string" &&
          ["question", "followup"].includes(t.kind) &&
          typeof t.parentQuestionId === "string" &&
          typeof t.question === "string" &&
          typeof t.transcript === "string" &&
          Number.isFinite(t.durationSec) &&
          t.durationSec >= 0 &&
          Array.isArray(t.competencies),
      )
    )
      return null;
    // Sessions saved before modes existed were continuous.
    if (!isInterviewMode(value.mode)) value.mode = "continuous";
    return value;
  } catch {
    return null;
  }
}

export function upgradeCompletedInterview(
  legacy: CompletedInterview,
  question: { text: string; competencies: string[] },
  id: string,
): InterviewSession {
  return {
    version: 2,
    id,
    interviewType: legacy.interviewType,
    mode: "one-off",
    status: "completed",
    askedQuestionIds: [legacy.questionId],
    eyeContactEnabled: legacy.eyeContactEnabled,
    feedback: legacy.feedback ? { [legacy.questionId]: legacy.feedback } : {},
    turns: [
      {
        id: `${id}:0`,
        kind: "question",
        parentQuestionId: legacy.questionId,
        question: question.text,
        competencies: question.competencies,
        transcript: legacy.transcript,
        durationSec: legacy.durationSec,
        gazeTrack: legacy.gazeTrack,
        star: null,
      },
    ],
  };
}

let sessionSnapshot: {
  raw: string | null;
  value: InterviewSession | null;
} | null = null;
export function getInterviewSessionSnapshot(): InterviewSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!sessionSnapshot || sessionSnapshot.raw !== raw) {
      sessionSnapshot = { raw, value: loadInterviewSession() };
    }
    return sessionSnapshot.value;
  } catch {
    return null;
  }
}
