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

test("a main answer and follow-up lead to a new bank question", () => {
  let state = initialFlow;
  for (const event of [
    { type: "intro_done" },
    { type: "asked" },
    { type: "record" },
    { type: "stop" },
  ] as const)
    state = interviewReducer(state, event);
  state = interviewReducer(state, {
    type: "transcribed",
    requestId: state.requestId,
  });
  state = interviewReducer(state, {
    type: "analyzed",
    requestId: state.requestId,
    hasFollowup: true,
  });
  expect(state.followups).toBe(1);
  for (const event of [
    { type: "asked" },
    { type: "record" },
    { type: "stop" },
  ] as const)
    state = interviewReducer(state, event);
  state = interviewReducer(state, {
    type: "transcribed",
    requestId: state.requestId,
  });
  state = interviewReducer(state, {
    type: "analyzed",
    requestId: state.requestId,
    hasFollowup: false,
  });
  expect(state.phase).toBe("choosing_next");
  state = interviewReducer(state, { type: "next" });
  expect(state.phase).toBe("asking");
  expect(state.followups).toBe(0);
});
