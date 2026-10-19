import type { GazeState } from "./classify";
import { LOOK_AWAY_MIN_MS, MAX_FRAME_GAP_MS } from "./config";

/** "untracked" covers time with no analyzed frames, e.g. the camera was off. */
export type TrackState = GazeState | "untracked";

/** A stretch of one state, in ms from the start of the recording. */
export type GazeSegment = { state: TrackState; start: number; end: number };

/**
 * Eye contact for one recording, as run-length segments covering
 * [0, durationMs] with no gaps. Small enough to store per answer and combine
 * across a session later.
 */
export type GazeTrack = { durationMs: number; segments: GazeSegment[] };

export type GazeSample = { t: number; state: GazeState };

export const TRACK_STATES: TrackState[] = [
  "camera",
  "screen",
  "away",
  "no_face",
  "untracked",
];

function emptyTotals(): Record<TrackState, number> {
  return { camera: 0, screen: 0, away: 0, no_face: 0, untracked: 0 };
}

/**
 * Turns per-frame states (t in ms from recording start, ascending) into
 * segments. Each frame holds until the next one, up to MAX_FRAME_GAP_MS;
 * anything not covered by a frame is untracked.
 */
export function buildTrack(
  samples: GazeSample[],
  durationMs: number,
): GazeTrack {
  const segments: GazeSegment[] = [];
  const push = (state: TrackState, start: number, end: number) => {
    start = Math.max(0, start);
    end = Math.min(durationMs, end);
    if (end <= start) return;
    const last = segments.at(-1);
    if (last && last.state === state && last.end === start) last.end = end;
    else segments.push({ state, start, end });
  };

  let covered = 0;
  samples.forEach((sample, i) => {
    push("untracked", covered, sample.t);
    const next = samples[i + 1]?.t ?? durationMs;
    const end = Math.min(next, sample.t + MAX_FRAME_GAP_MS);
    push(sample.state, Math.max(sample.t, covered), end);
    covered = Math.max(covered, end);
  });
  push("untracked", covered, durationMs);

  return { durationMs, segments };
}

export type GazeSummary = {
  answers: number;
  durationMs: number;
  /** Total ms in each state. */
  ms: Record<TrackState, number>;
  /** Time with the camera running (everything except untracked). */
  trackedMs: number;
  /**
   * Share of tracked time in each state, 0..1. No face counts as tracked:
   * if the camera can't see your face, you aren't making eye contact.
   * Null when nothing was tracked.
   */
  share: Record<Exclude<TrackState, "untracked">, number> | null;
  /** Away stretches of at least LOOK_AWAY_MIN_MS. */
  lookAways: number;
  longestLookAwayMs: number;
  longestEyeContactMs: number;
};

/** Combines any number of recordings (one answer, or a whole session). */
export function summarizeGaze(tracks: GazeTrack[]): GazeSummary {
  const ms = emptyTotals();
  let lookAways = 0;
  let longestLookAwayMs = 0;
  let longestEyeContactMs = 0;

  for (const { segments } of tracks) {
    for (const { state, start, end } of segments) {
      const length = end - start;
      ms[state] += length;
      if (state === "away") {
        if (length >= LOOK_AWAY_MIN_MS) lookAways++;
        longestLookAwayMs = Math.max(longestLookAwayMs, length);
      } else if (state === "camera") {
        longestEyeContactMs = Math.max(longestEyeContactMs, length);
      }
    }
  }

  const trackedMs = ms.camera + ms.screen + ms.away + ms.no_face;
  return {
    answers: tracks.length,
    durationMs: tracks.reduce((sum, t) => sum + t.durationMs, 0),
    ms,
    trackedMs,
    share: trackedMs
      ? {
          camera: ms.camera / trackedMs,
          screen: ms.screen / trackedMs,
          away: ms.away / trackedMs,
          no_face: ms.no_face / trackedMs,
        }
      : null,
    lookAways,
    longestLookAwayMs,
    longestEyeContactMs,
  };
}

export type GazeBucket = {
  start: number;
  end: number;
  ms: Record<TrackState, number>;
};

/** Splits a track into fixed-length time buckets (the last may be shorter). */
export function bucketTrack(track: GazeTrack, bucketMs: number): GazeBucket[] {
  const count = Math.max(1, Math.ceil(track.durationMs / bucketMs));
  const buckets: GazeBucket[] = Array.from({ length: count }, (_, i) => ({
    start: i * bucketMs,
    end: Math.min((i + 1) * bucketMs, track.durationMs),
    ms: emptyTotals(),
  }));

  for (const { state, start, end } of track.segments) {
    const first = Math.floor(start / bucketMs);
    const last = Math.min(count - 1, Math.ceil(end / bucketMs) - 1);
    for (let i = first; i <= last; i++) {
      const overlap =
        Math.min(end, buckets[i].end) - Math.max(start, buckets[i].start);
      if (overlap > 0) buckets[i].ms[state] += overlap;
    }
  }
  return buckets;
}

const BUCKET_SIZES_MS = [1, 2, 5, 10, 15, 30, 60, 120, 300].map(
  (s) => s * 1000,
);

/** Smallest round bucket size that keeps the chart at or under maxColumns. */
export function chooseBucketMs(tracks: GazeTrack[], maxColumns = 30) {
  return (
    BUCKET_SIZES_MS.find(
      (size) =>
        tracks.reduce(
          (sum, t) => sum + Math.max(1, Math.ceil(t.durationMs / size)),
          0,
        ) <= maxColumns,
    ) ?? BUCKET_SIZES_MS[BUCKET_SIZES_MS.length - 1]
  );
}
