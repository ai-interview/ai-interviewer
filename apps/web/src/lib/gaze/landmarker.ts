import type {
  FaceLandmarker,
  FaceLandmarkerOptions,
} from "@mediapipe/tasks-vision";

// Served from public/mediapipe/ (see scripts/setup-gaze-assets.mjs).
const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/mediapipe/face_landmarker.task";

export type Delegate = "GPU" | "CPU";
export type LoadedLandmarker = {
  landmarker: FaceLandmarker;
  delegate: Delegate;
};

let loading: Promise<LoadedLandmarker> | null = null;
let lastTimestamp = 0;

/**
 * VIDEO mode requires strictly increasing timestamps per landmarker. The
 * landmarker is shared, so two loops (e.g. recording + debug panel) could
 * otherwise send the same animation-frame time.
 */
export function nextVideoTimestamp(now: number) {
  lastTimestamp = Math.max(now, lastTimestamp + 1);
  return lastTimestamp;
}

/**
 * Loads Face Landmarker once per page and shares it. The MediaPipe bundle is
 * imported lazily so it only downloads when tracking is actually used.
 */
export function loadFaceLandmarker() {
  loading ??= create().catch((e) => {
    loading = null; // allow a retry
    throw e;
  });
  return loading;
}

let consoleFilterInstalled = false;

/**
 * TFLite writes its INFO-level logs (e.g. "INFO: Created TensorFlow Lite
 * XNNPACK delegate for CPU.") to console.error, which trips Next's dev error
 * overlay. Drop lines starting with "INFO: "; everything else passes through.
 */
function muteTfliteInfoLog() {
  if (consoleFilterInstalled) return;
  consoleFilterInstalled = true;
  const consoleError = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith("INFO: ")) return;
    consoleError(...args);
  };
}

async function create(): Promise<LoadedLandmarker> {
  muteTfliteInfoLog();
  const { FaceLandmarker, FilesetResolver } =
    await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const options = (delegate: Delegate): FaceLandmarkerOptions => ({
    baseOptions: { modelAssetPath: MODEL_PATH, delegate },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });

  try {
    const landmarker = await FaceLandmarker.createFromOptions(
      fileset,
      options("GPU"),
    );
    return { landmarker, delegate: "GPU" };
  } catch {
    // WebGL2 unavailable or the GPU delegate failed; CPU is slower but works.
    const landmarker = await FaceLandmarker.createFromOptions(
      fileset,
      options("CPU"),
    );
    return { landmarker, delegate: "CPU" };
  }
}
