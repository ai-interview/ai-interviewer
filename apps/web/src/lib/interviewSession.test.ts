import { expect, test, vi } from "vitest";
import {
  groupTurns,
  upgradeCompletedInterview,
  saveInterviewSession,
  loadInterviewSession,
} from "./interviewSession";
test("legacy answer becomes a grouped session and survives storage", () => {
  let raw: string | null = null;
  vi.stubGlobal("sessionStorage", {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
  });
  const session = upgradeCompletedInterview(
    {
      interviewType: "general",
      questionId: "failure",
      transcript: "I learned.",
      durationSec: 3,
      gazeTrack: null,
      eyeContactEnabled: false,
    },
    { text: "Describe a failure", competencies: ["ownership"] },
    "session",
  );
  expect(groupTurns(session)).toHaveLength(1);
  expect(saveInterviewSession(session)).toBe(true);
  expect(loadInterviewSession()).toEqual(session);
  raw = '{"version":2}';
  expect(loadInterviewSession()).toBeNull();
  vi.unstubAllGlobals();
});

test("sessions saved before modes existed load as continuous", () => {
  let raw: string | null = null;
  vi.stubGlobal("sessionStorage", {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
  });
  const session = upgradeCompletedInterview(
    {
      interviewType: "general",
      questionId: "failure",
      transcript: "I learned.",
      durationSec: 3,
      gazeTrack: null,
      eyeContactEnabled: false,
    },
    { text: "Describe a failure", competencies: ["ownership"] },
    "session",
  );
  expect(session.mode).toBe("one-off");
  saveInterviewSession(session);
  expect(loadInterviewSession()?.mode).toBe("one-off");
  raw = JSON.stringify({ ...session, mode: undefined });
  expect(loadInterviewSession()?.mode).toBe("continuous");
  vi.unstubAllGlobals();
});
