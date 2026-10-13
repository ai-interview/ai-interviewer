"use client";

import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState } from "react";

import { extractFeatures, type GazeFeatures } from "@/lib/gaze/features";
import {
  loadFaceLandmarker,
  nextVideoTimestamp,
  type Delegate,
} from "@/lib/gaze/landmarker";

// ~15 checks per second is plenty for eye contact and keeps CPU use low.
const DETECT_INTERVAL_MS = 1000 / 15;

export type FaceFrame = {
  /** performance.now() when the frame was analyzed. */
  timestamp: number;
  /** Size of the camera frame the landmarks are normalized to. */
  width: number;
  height: number;
  /** Null when no face was found. */
  landmarks: NormalizedLandmark[] | null;
  features: GazeFeatures | null;
  inferenceMs: number;
  fps: number;
};

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "running"; delegate: Delegate; frame: FaceFrame | null }
  | { status: "error"; error: string };

/**
 * Runs MediaPipe Face Landmarker on a camera stream while `enabled`. Plays the
 * stream in its own hidden <video>, so it doesn't depend on how the preview is
 * rendered (e.g. mirrored). `onFrame` is called for every analyzed frame.
 */
export function useFaceLandmarks(
  stream: MediaStream | null,
  enabled: boolean,
  onFrame?: (frame: FaceFrame) => void,
) {
  const [state, setState] = useState<State>({ status: "idle" });
  const onFrameRef = useRef(onFrame);

  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  useEffect(() => {
    if (!enabled || !stream) return;

    let cancelled = false;
    let rafId: number | null = null;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;

    void (async () => {
      setState({ status: "loading" });
      try {
        const [{ landmarker, delegate }] = await Promise.all([
          loadFaceLandmarker(),
          video.play(),
        ]);
        if (cancelled) return;
        setState({ status: "running", delegate, frame: null });

        let lastRun = 0;
        let fps = 0;
        const tick = (now: number) => {
          rafId = requestAnimationFrame(tick);
          if (now - lastRun < DETECT_INTERVAL_MS) return;
          if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
          if (lastRun) {
            const instant = 1000 / (now - lastRun);
            fps = fps ? fps * 0.9 + instant * 0.1 : instant; // smoothed
          }
          lastRun = now;

          const started = performance.now();
          let result;
          try {
            result = landmarker.detectForVideo(video, nextVideoTimestamp(now));
          } catch (e) {
            if (rafId !== null) cancelAnimationFrame(rafId);
            setState({
              status: "error",
              error: `Face tracking stopped: ${e instanceof Error ? e.message : e}`,
            });
            return;
          }
          const width = video.videoWidth;
          const height = video.videoHeight;
          const frame: FaceFrame = {
            timestamp: now,
            width,
            height,
            landmarks: result.faceLandmarks[0] ?? null,
            features: extractFeatures(result, width, height),
            inferenceMs: performance.now() - started,
            fps,
          };
          setState({ status: "running", delegate, frame });
          onFrameRef.current?.(frame);
        };
        rafId = requestAnimationFrame(tick);
      } catch (e) {
        if (cancelled) return;
        setState({
          status: "error",
          error:
            e instanceof Error
              ? `Face tracking failed to start: ${e.message}`
              : "Face tracking failed to start.",
        });
      }
    })();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      video.pause();
      video.srcObject = null;
      setState({ status: "idle" });
    };
  }, [stream, enabled]);

  return state;
}
