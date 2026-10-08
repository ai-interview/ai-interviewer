import {
  BLINK_THRESHOLD,
  DEFAULT_CENTER,
  DEFAULT_ZONES,
  IRIS_RADIUS_RATIO,
  MIN_STATE_MS,
} from "./config";
import type { GazeFeatures } from "./features";

export type GazeState = "camera" | "screen" | "away" | "no_face";
export type GazeCenter = typeof DEFAULT_CENTER;
export type GazeZones = typeof DEFAULT_ZONES;
/** Estimated gaze direction in degrees from the camera. +h = user's left, +v = down. */
export type GazeAngles = { h: number; v: number };

const RAD_TO_DEG = 180 / Math.PI;

/** Eye rotation in degrees for an iris offset given in eye widths. */
export function eyeAngle(offset: number) {
  const sin = Math.max(-1, Math.min(1, offset / IRIS_RADIUS_RATIO));
  return Math.asin(sin) * RAD_TO_DEG;
}

/** Where the user is looking: head direction plus eye direction within the head. */
export function gazeAngles(
  features: GazeFeatures,
  center: GazeCenter = DEFAULT_CENTER,
): GazeAngles {
  return {
    h:
      features.head.yaw - center.yaw + eyeAngle(features.iris.x - center.irisX),
    v:
      features.head.pitch -
      center.pitch +
      eyeAngle(features.iris.y - center.irisY),
  };
}

function inZone({ h, v }: GazeAngles, zone: GazeZones["camera"]) {
  return Math.abs(h) <= zone.h && v >= -zone.up && v <= zone.down;
}

export function classifyAngles(
  angles: GazeAngles,
  zones: GazeZones = DEFAULT_ZONES,
): Exclude<GazeState, "no_face"> {
  if (inZone(angles, zones.camera)) return "camera";
  if (inZone(angles, zones.screen)) return "screen";
  return "away";
}

/**
 * Raw state for one frame. Returns null mid-blink, when the eyes can't be
 * read; callers should keep the previous state for those frames.
 */
export function classifyGaze(
  features: GazeFeatures | null,
  center: GazeCenter = DEFAULT_CENTER,
  zones: GazeZones = DEFAULT_ZONES,
): GazeState | null {
  if (!features) return "no_face";
  if (features.blink > BLINK_THRESHOLD) return null;
  return classifyAngles(gazeAngles(features, center), zones);
}

/**
 * Debounces per-frame states: the output only switches once a new state has
 * held for `minMs`, so a single noisy frame doesn't count as a glance away.
 * Null inputs (blinks) keep the current state. The first reading counts
 * immediately.
 */
export function createGazeSmoother(minMs = MIN_STATE_MS) {
  let current: GazeState | null = null;
  let pending: { state: GazeState; since: number } | null = null;

  return (timestamp: number, raw: GazeState | null): GazeState | null => {
    if (raw === null) return current;
    if (current === null || raw === current) {
      current = raw;
      pending = null;
      return current;
    }
    if (pending?.state !== raw) pending = { state: raw, since: timestamp };
    if (timestamp - pending.since >= minMs) {
      current = raw;
      pending = null;
    }
    return current;
  };
}

export type GazeSmoother = ReturnType<typeof createGazeSmoother>;
