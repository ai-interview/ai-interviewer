import { describe, expect, it } from "vitest";

import type { GazeState } from "./classify";
import {
  bucketTrack,
  buildTrack,
  chooseBucketMs,
  summarizeGaze,
  type GazeTrack,
} from "./summarize";

/** Frames every `step` ms from `from` (inclusive) to `to` (exclusive). */
function frames(state: GazeState, from: number, to: number, step = 100) {
  const out = [];
  for (let t = from; t < to; t += step) out.push({ t, state });
  return out;
}

describe("buildTrack", () => {
  it("covers the whole recording with merged segments", () => {
    const track = buildTrack(
      [...frames("camera", 0, 1000), ...frames("away", 1000, 2000)],
      2000,
    );
    expect(track.segments).toEqual([
      { state: "camera", start: 0, end: 1000 },
      { state: "away", start: 1000, end: 2000 },
    ]);
  });

  it("marks time before the first frame and after the last as untracked", () => {
    const track = buildTrack(frames("camera", 300, 1000), 3000);
    expect(track.segments).toEqual([
      { state: "untracked", start: 0, end: 300 },
      { state: "camera", start: 300, end: 1400 }, // last frame holds 500 ms
      { state: "untracked", start: 1400, end: 3000 },
    ]);
  });

  it("treats a long gap between frames (camera off) as untracked", () => {
    const track = buildTrack(
      [...frames("camera", 0, 1000), ...frames("camera", 4000, 5000)],
      5000,
    );
    expect(track.segments).toEqual([
      { state: "camera", start: 0, end: 1400 },
      { state: "untracked", start: 1400, end: 4000 },
      { state: "camera", start: 4000, end: 5000 },
    ]);
  });

  it("is all untracked when there were no frames", () => {
    expect(buildTrack([], 2000).segments).toEqual([
      { state: "untracked", start: 0, end: 2000 },
    ]);
  });

  it("clamps frames that arrive after the recording ended", () => {
    const track = buildTrack(frames("screen", 0, 1200), 1000);
    expect(track.segments).toEqual([{ state: "screen", start: 0, end: 1000 }]);
  });
});

function track(...parts: [GazeState | "untracked", number][]): GazeTrack {
  let t = 0;
  const segments = parts.map(([state, length]) => {
    const segment = { state, start: t, end: t + length };
    t += length;
    return segment;
  });
  return { durationMs: t, segments };
}

describe("summarizeGaze", () => {
  it("computes shares of tracked time, ignoring untracked", () => {
    const summary = summarizeGaze([
      track(
        ["camera", 6000],
        ["screen", 2000],
        ["away", 1000],
        ["no_face", 1000],
        ["untracked", 5000],
      ),
    ]);
    expect(summary.durationMs).toBe(15000);
    expect(summary.trackedMs).toBe(10000);
    expect(summary.share).toEqual({
      camera: 0.6,
      screen: 0.2,
      away: 0.1,
      no_face: 0.1,
    });
  });

  it("counts only away stretches of at least 2 s as look-aways", () => {
    const summary = summarizeGaze([
      track(
        ["camera", 4000],
        ["away", 1500],
        ["camera", 7000],
        ["away", 2000],
        ["camera", 1000],
        ["away", 3500],
      ),
    ]);
    expect(summary.lookAways).toBe(2);
    expect(summary.longestLookAwayMs).toBe(3500);
    expect(summary.longestEyeContactMs).toBe(7000);
  });

  it("combines several recordings without joining streaks across them", () => {
    const summary = summarizeGaze([
      track(["camera", 3000]),
      track(["camera", 4000], ["away", 1000]),
    ]);
    expect(summary.answers).toBe(2);
    expect(summary.share?.camera).toBeCloseTo(7 / 8);
    expect(summary.longestEyeContactMs).toBe(4000);
  });

  it("has no shares when nothing was tracked", () => {
    expect(summarizeGaze([track(["untracked", 5000])]).share).toBeNull();
    expect(summarizeGaze([]).share).toBeNull();
  });
});

describe("bucketTrack", () => {
  it("splits segments across bucket boundaries", () => {
    const buckets = bucketTrack(track(["camera", 1500], ["away", 1000]), 1000);
    expect(buckets).toHaveLength(3);
    expect(buckets[0].ms.camera).toBe(1000);
    expect(buckets[1].ms).toMatchObject({ camera: 500, away: 500 });
    expect(buckets[2]).toMatchObject({ start: 2000, end: 2500 });
    expect(buckets[2].ms.away).toBe(500);
  });

  it("always returns at least one bucket", () => {
    expect(bucketTrack({ durationMs: 0, segments: [] }, 1000)).toHaveLength(1);
  });
});

describe("chooseBucketMs", () => {
  it("picks the smallest round size that fits", () => {
    expect(chooseBucketMs([track(["camera", 20_000])])).toBe(1000);
    expect(chooseBucketMs([track(["camera", 90_000])])).toBe(5000);
    expect(chooseBucketMs([track(["camera", 5 * 60_000])])).toBe(10_000); // 30 columns
    expect(chooseBucketMs([track(["camera", 5 * 60_000 + 1])])).toBe(15_000);
  });

  it("counts columns across all recordings", () => {
    const answers = [1, 2, 3, 4].map(() => track(["camera", 60_000]));
    expect(chooseBucketMs(answers)).toBe(10_000); // 4 × 6 = 24 columns
  });
});
