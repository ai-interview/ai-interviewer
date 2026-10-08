import type {
  Category,
  FaceLandmarkerResult,
  Matrix,
  NormalizedLandmark,
} from "@mediapipe/tasks-vision";

/** Head rotation in degrees. Yaw = turn left/right, pitch = nod, roll = tilt. */
export type HeadPose = { yaw: number; pitch: number; roll: number };

/**
 * Raw per-frame signals that the gaze classifier will combine. All are in the
 * unmirrored camera image: +x is toward the right of the image (the user's
 * left), +y is down. Zero is "neutral", not necessarily "at the camera"; the
 * classifier's thresholds account for the offset.
 */
export type GazeFeatures = {
  head: HeadPose;
  /** Iris position within the eye, averaged over both eyes; 0 = centered. */
  iris: { x: number; y: number };
  /** Same idea from MediaPipe's eyeLook* blendshapes, roughly -1..1. */
  blendshapes: { x: number; y: number };
  /** Max of eyeBlinkLeft/Right, 0..1. Iris readings are unreliable when high. */
  blink: number;
};

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Euler angles from MediaPipe's facial transformation matrix (4x4,
 * column-major), decomposed as R = Ry(yaw) * Rx(pitch) * Rz(roll).
 */
export function headPoseFromMatrix({ data }: Matrix): HeadPose {
  const r = (row: number, col: number) => data[col * 4 + row];
  const sinPitch = Math.max(-1, Math.min(1, -r(1, 2)));
  const pitch = Math.asin(sinPitch);

  let yaw: number;
  let roll: number;
  if (Math.abs(sinPitch) < 0.9999999) {
    yaw = Math.atan2(r(0, 2), r(2, 2));
    roll = Math.atan2(r(1, 0), r(1, 1));
  } else {
    // Gimbal lock (looking straight up/down); never happens with a real face.
    yaw = Math.atan2(-r(2, 0), r(0, 0));
    roll = 0;
  }
  return {
    yaw: yaw * RAD_TO_DEG,
    pitch: pitch * RAD_TO_DEG,
    roll: roll * RAD_TO_DEG,
  };
}

// Face mesh indices. Corners are listed image-left first so both eyes measure
// in the same direction. 468/473 are iris centers (only in the 478-point mesh).
export const EYES = {
  right: { from: 33, to: 133, iris: 468 },
  left: { from: 362, to: 263, iris: 473 },
} as const;

/**
 * Where the iris sits relative to the line between the eye corners, in units
 * of eye width: x = 0 at the midpoint, y = 0 on the line. Uses pixel space
 * (normalized coords scaled by the frame size) so the axes aren't stretched.
 */
export function irisOffset(
  landmarks: NormalizedLandmark[],
  eye: { from: number; to: number; iris: number },
  width: number,
  height: number,
) {
  const a = landmarks[eye.from];
  const b = landmarks[eye.to];
  const iris = landmarks[eye.iris];
  const dx = (b.x - a.x) * width;
  const dy = (b.y - a.y) * height;
  const px = (iris.x - a.x) * width;
  const py = (iris.y - a.y) * height;
  const lengthSq = dx * dx + dy * dy;
  return {
    x: (px * dx + py * dy) / lengthSq - 0.5,
    y: (dx * py - dy * px) / lengthSq,
  };
}

/** Horizontal/vertical gaze from eyeLook* blendshapes, in image directions. */
export function blendshapeGaze(categories: Category[]) {
  const score = (name: string) =>
    categories.find((c) => c.categoryName === name)?.score ?? 0;
  // The user's left eye looking "out" and right eye looking "in" both mean
  // looking toward the user's left, which is +x in the unmirrored image.
  const toUsersLeft =
    score("eyeLookOutLeft") +
    score("eyeLookInRight") -
    score("eyeLookInLeft") -
    score("eyeLookOutRight");
  const down =
    score("eyeLookDownLeft") +
    score("eyeLookDownRight") -
    score("eyeLookUpLeft") -
    score("eyeLookUpRight");
  return {
    gaze: { x: toUsersLeft / 2, y: down / 2 },
    blink: Math.max(score("eyeBlinkLeft"), score("eyeBlinkRight")),
  };
}

/** Pulls gaze features for the first face, or null if no usable face. */
export function extractFeatures(
  result: FaceLandmarkerResult,
  width: number,
  height: number,
): GazeFeatures | null {
  const landmarks = result.faceLandmarks[0];
  const matrix = result.facialTransformationMatrixes[0];
  const blendshapes = result.faceBlendshapes[0];
  if (!landmarks || landmarks.length < 478 || !matrix || !blendshapes) {
    return null;
  }

  const right = irisOffset(landmarks, EYES.right, width, height);
  const left = irisOffset(landmarks, EYES.left, width, height);
  const { gaze, blink } = blendshapeGaze(blendshapes.categories);

  return {
    head: headPoseFromMatrix(matrix),
    iris: { x: (right.x + left.x) / 2, y: (right.y + left.y) / 2 },
    blendshapes: gaze,
    blink,
  };
}
