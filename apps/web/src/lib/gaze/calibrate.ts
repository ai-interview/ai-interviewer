import type { GazeCenter } from "./classify";
import { BLINK_THRESHOLD, CALIBRATION_MIN_FRAMES } from "./config";
import type { GazeFeatures } from "./features";

/**
 * A user's own head pose and iris position when looking at their camera,
 * saved with their profile. It replaces DEFAULT_CENTER, which assumes the
 * camera sits centered above the screen.
 */
export type GazeCalibration = { center: GazeCenter; calibratedAt: string };

const CENTER_KEYS = ["yaw", "pitch", "irisX", "irisY"] as const;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Center from frames captured while the user looked at the camera. Uses the
 * median, so a quick glance away during the capture doesn't move it. Returns
 * null when too few frames had a readable face.
 */
export function calibrationCenter(
  frames: (GazeFeatures | null)[],
  minFrames = CALIBRATION_MIN_FRAMES,
): GazeCenter | null {
  const usable = frames.filter(
    (f): f is GazeFeatures => f !== null && f.blink <= BLINK_THRESHOLD,
  );
  if (usable.length < minFrames) return null;
  return {
    yaw: median(usable.map((f) => f.head.yaw)),
    pitch: median(usable.map((f) => f.head.pitch)),
    irisX: median(usable.map((f) => f.iris.x)),
    irisY: median(usable.map((f) => f.iris.y)),
  };
}

/** Reads a stored calibration, or null if it's missing or malformed. */
export function parseGazeCalibration(raw: unknown): GazeCalibration | null {
  if (!raw || typeof raw !== "object") return null;
  const { center, calibratedAt } = raw as Record<string, unknown>;
  if (!center || typeof center !== "object") return null;
  if (typeof calibratedAt !== "string") return null;
  const values = center as Record<string, unknown>;
  if (
    !CENTER_KEYS.every(
      (key) => typeof values[key] === "number" && Number.isFinite(values[key]),
    )
  ) {
    return null;
  }
  return {
    center: {
      yaw: values.yaw as number,
      pitch: values.pitch as number,
      irisX: values.irisX as number,
      irisY: values.irisY as number,
    },
    calibratedAt,
  };
}
