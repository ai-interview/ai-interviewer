// Default gaze settings, used until a user calibrates. These are deliberately
// rough: monitor size, camera position and lens all shift the real values, so
// the goal is a relative camera / screen / away estimate, not exact angles.
// Starting values come from the first debug-panel captures (2026-10-07).

/** Head pose and iris position when looking straight at the camera. */
export const DEFAULT_CENTER = {
  yaw: 0,
  pitch: -3,
  irisX: -0.02,
  // The iris naturally sits a little above the line between the eye corners.
  irisY: -0.09,
};

/**
 * Gaze zones in degrees from the camera. +h is the user's left, +v is down.
 * The screen sits below the camera, so its zone reaches further down than up.
 * Anything outside the screen zone counts as away.
 */
export const DEFAULT_ZONES = {
  camera: { h: 6, up: 6, down: 6 },
  screen: { h: 18, up: 6, down: 14 },
};

/** Above this blink score the iris reading is unreliable, so it's skipped. */
export const BLINK_THRESHOLD = 0.5;

/** A new state only counts once it has lasted this long (filters flicker). */
export const MIN_STATE_MS = 300;

/**
 * Iris offset (in eye widths) per unit of sin(eye rotation). Eyeball radius is
 * about 12 mm and eye width about 30 mm, so roughly 0.4. Only an estimate;
 * calibration absorbs the error.
 */
export const IRIS_RADIUS_RATIO = 0.4;

/**
 * Longest stretch a single analyzed frame can stand for. Gaps between frames
 * longer than this (camera off, tab hidden) count as untracked time.
 */
export const MAX_FRAME_GAP_MS = 500;

/** Time spent "away" only counts as a look-away once it lasts this long. */
export const LOOK_AWAY_MIN_MS = 2000;

/**
 * Recommended share of time looking at the camera, as fractions (e.g.
 * { min: 0.6, max: 0.8 }). Null until we research what's recommended for
 * video interviews; the report shows "target TBD" meanwhile.
 */
export const TARGET_EYE_CONTACT: { min: number; max: number } | null = null;

/** How long the settings calibration records the user looking at the camera. */
export const CALIBRATION_MS = 3000;

/**
 * Usable frames (face found, not blinking) a calibration needs. The capture
 * gets about 45 at 15 fps, so this allows for blinks and dropped frames.
 */
export const CALIBRATION_MIN_FRAMES = 15;
