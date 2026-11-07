import { expect, test } from "vitest";
import { initialFlow, interviewReducer } from "./interviewFlow";
test("finish preserves in-progress transcription and ignores stale analysis", () => {
  const recording = { ...initialFlow, phase: "recording" as const };
  const ending = interviewReducer(recording, { type: "finish" });
  expect(ending.phase).toBe("transcribing");
  expect(
    interviewReducer(ending, { type: "transcribed", requestId: 1 }).phase,
  ).toBe("wrapping_up");
  expect(interviewReducer(ending, { type: "transcribed", requestId: 0 })).toBe(
    ending,
  );
});
test("follow-up cap prevents a third probe", () => {
  const state = {
    ...initialFlow,
    phase: "choosing_next" as const,
    followups: 2,
  };
  expect(interviewReducer(state, { type: "another_followup" })).toBe(state);
  expect(interviewReducer(state, { type: "next" }).followups).toBe(0);
});
