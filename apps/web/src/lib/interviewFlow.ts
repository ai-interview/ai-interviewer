import type { InterviewMode } from "./interviewTypes";

/** Pure flow foundation; the room will adopt this in stage 4. */
export type Phase =
  | "intro"
  | "asking"
  | "awaiting_answer"
  | "recording"
  | "transcribing"
  | "analyzing"
  | "choosing_next"
  | "wrapping_up";
export type Flow = {
  /** One-off interviews end after the first answer, with no follow-ups. */
  mode: InterviewMode;
  phase: Phase;
  requestId: number;
  followups: number;
  ending: boolean;
};
export function createFlow(mode: InterviewMode): Flow {
  return { mode, phase: "intro", requestId: 0, followups: 0, ending: false };
}
export type Event =
  | {
      type:
        | "intro_done"
        | "asked"
        | "record"
        | "stop"
        | "finish"
        | "next"
        | "another_followup";
    }
  | { type: "transcribed"; requestId: number; empty?: boolean }
  | { type: "analyzed"; requestId: number; hasFollowup: boolean }
  | { type: "failed"; requestId: number };
export function interviewReducer(state: Flow, event: Event): Flow {
  if (state.phase === "wrapping_up") return state;
  if ("requestId" in event && event.requestId !== state.requestId) return state;
  switch (event.type) {
    case "intro_done":
      return state.phase === "intro" ? { ...state, phase: "asking" } : state;
    case "asked":
      return state.phase === "asking"
        ? { ...state, phase: "awaiting_answer" }
        : state;
    case "record":
      return state.phase === "awaiting_answer"
        ? { ...state, phase: "recording" }
        : state;
    case "stop":
      return state.phase === "recording"
        ? { ...state, phase: "transcribing", requestId: state.requestId + 1 }
        : state;
    case "transcribed":
      if (state.phase !== "transcribing") return state;
      return {
        ...state,
        phase: event.empty
          ? "awaiting_answer"
          : state.ending || state.mode === "one-off"
            ? "wrapping_up"
            : "analyzing",
        ending: event.empty ? false : state.ending,
      };
    case "analyzed":
      if (state.phase !== "analyzing") return state;
      return event.hasFollowup && state.followups < 2
        ? { ...state, phase: "asking", followups: state.followups + 1 }
        : { ...state, phase: "choosing_next" };
    case "failed":
      return {
        ...state,
        phase:
          state.phase === "transcribing" ? "awaiting_answer" : "choosing_next",
        ending: false,
      };
    case "next":
      return state.phase === "choosing_next" && state.mode === "continuous"
        ? {
            ...createFlow(state.mode),
            phase: "asking",
            requestId: state.requestId + 1,
          }
        : state;
    case "another_followup":
      return state.phase === "choosing_next" &&
        state.mode === "continuous" &&
        state.followups < 2
        ? { ...state, phase: "analyzing", requestId: state.requestId + 1 }
        : state;
    case "finish":
      if (state.phase === "recording")
        return {
          ...state,
          ending: true,
          phase: "transcribing",
          requestId: state.requestId + 1,
        };
      if (state.phase === "transcribing") return { ...state, ending: true };
      return { ...state, phase: "wrapping_up", requestId: state.requestId + 1 };
  }
}
