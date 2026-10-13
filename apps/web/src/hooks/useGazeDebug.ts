"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useFaceLandmarks, type FaceFrame } from "@/hooks/useFaceLandmarks";
import {
  classifyGaze,
  createGazeSmoother,
  gazeAngles,
  type GazeAngles,
  type GazeSmoother,
  type GazeState,
} from "@/lib/gaze/classify";

export const CAPTURE_LABELS = ["camera", "screen", "away"] as const;
export type CaptureLabel = (typeof CAPTURE_LABELS)[number];

export type CaptureSample = {
  /** Which capture this sample belongs to, counting from 1. */
  run: number;
  label: CaptureLabel;
  timestamp: number;
  /** Smoothed classifier output for this frame. */
  state: GazeState | null;
  /** Estimated gaze direction in degrees from the camera. */
  h: number;
  v: number;
  yaw: number;
  pitch: number;
  roll: number;
  irisX: number;
  irisY: number;
  blendshapeX: number;
  blendshapeY: number;
  blink: number;
};

export type LiveGaze = { state: GazeState | null; angles: GazeAngles | null };

// After clicking, give the user a moment to look where they should, then
// record for a few seconds.
const LEAD_IN_MS = 1000;
const CAPTURE_MS = 5000;

type CapturePhase = {
  label: CaptureLabel;
  phase: "ready" | "recording";
} | null;

/**
 * Dev-only: live face tracking and gaze classification, plus labelled sample
 * capture for checking and tuning the default thresholds.
 */
export function useGazeDebug(stream: MediaStream | null, enabled: boolean) {
  const [samples, setSamples] = useState<CaptureSample[]>([]);
  const [capture, setCapture] = useState<CapturePhase>(null);
  const [live, setLive] = useState<LiveGaze>({ state: null, angles: null });
  const recordingRef = useRef<{ label: CaptureLabel; run: number } | null>(
    null,
  );
  const runCountRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const smootherRef = useRef<GazeSmoother | null>(null);

  const onFrame = useCallback((frame: FaceFrame) => {
    smootherRef.current ??= createGazeSmoother();
    const f = frame.features;
    const state = smootherRef.current(frame.timestamp, classifyGaze(f));
    const angles = f ? gazeAngles(f) : null;
    setLive({ state, angles });

    const recording = recordingRef.current;
    if (!recording || !f || !angles) return;
    setSamples((prev) => [
      ...prev,
      {
        run: recording.run,
        label: recording.label,
        timestamp: frame.timestamp,
        state,
        h: angles.h,
        v: angles.v,
        yaw: f.head.yaw,
        pitch: f.head.pitch,
        roll: f.head.roll,
        irisX: f.iris.x,
        irisY: f.iris.y,
        blendshapeX: f.blendshapes.x,
        blendshapeY: f.blendshapes.y,
        blink: f.blink,
      },
    ]);
  }, []);

  const tracking = useFaceLandmarks(stream, enabled, onFrame);

  const cancelCapture = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    recordingRef.current = null;
    setCapture(null);
  }, []);

  const startCapture = useCallback(
    (label: CaptureLabel) => {
      cancelCapture();
      setCapture({ label, phase: "ready" });
      timersRef.current = [
        window.setTimeout(() => {
          recordingRef.current = { label, run: ++runCountRef.current };
          setCapture({ label, phase: "recording" });
        }, LEAD_IN_MS),
        window.setTimeout(cancelCapture, LEAD_IN_MS + CAPTURE_MS),
      ];
    },
    [cancelCapture],
  );

  const clearSamples = useCallback(() => {
    runCountRef.current = 0;
    setSamples([]);
  }, []);

  // Stop any capture in progress and start smoothing fresh when tracking is
  // turned off or the camera changes.
  useEffect(() => {
    if (!enabled || !stream) return;
    return () => {
      cancelCapture();
      smootherRef.current = null;
      setLive({ state: null, angles: null });
    };
  }, [enabled, stream, cancelCapture]);

  return { tracking, live, capture, samples, startCapture, clearSamples };
}
