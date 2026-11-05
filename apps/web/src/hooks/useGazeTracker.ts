"use client";

import { useCallback, useEffect, useRef } from "react";

import { useFaceLandmarks, type FaceFrame } from "@/hooks/useFaceLandmarks";
import {
  classifyGaze,
  createGazeSmoother,
  type GazeCenter,
  type GazeSmoother,
} from "@/lib/gaze/classify";
import { DEFAULT_CENTER } from "@/lib/gaze/config";
import { loadFaceLandmarker } from "@/lib/gaze/landmarker";
import {
  buildTrack,
  type GazeSample,
  type GazeTrack,
} from "@/lib/gaze/summarize";

type Session = {
  startedAt: number;
  samples: GazeSample[];
  smoother: GazeSmoother;
};

/**
 * Tracks where the user looks while `recording` is true. Call `finish()` when
 * the recording stops to get that answer's GazeTrack. Turning the camera off
 * mid-answer leaves an untracked gap rather than counting as looking away.
 * `center` is the user's calibration, if they have one.
 */
export function useGazeTracker(
  stream: MediaStream | null,
  recording: boolean,
  center: GazeCenter = DEFAULT_CENTER,
) {
  const sessionRef = useRef<Session | null>(null);

  const onFrame = useCallback(
    (frame: FaceFrame) => {
      const session = sessionRef.current;
      if (!session || frame.timestamp < session.startedAt) return;
      const state = session.smoother(
        frame.timestamp,
        classifyGaze(frame.features, center),
      );
      if (state) {
        session.samples.push({
          t: frame.timestamp - session.startedAt,
          state,
        });
      }
    },
    [center],
  );

  const tracking = useFaceLandmarks(stream, recording, onFrame);

  // Load the model as soon as the camera is on, so the first seconds of an
  // answer aren't lost to startup.
  useEffect(() => {
    if (stream) loadFaceLandmarker().catch(() => {});
  }, [stream]);

  useEffect(() => {
    if (!recording) return;
    sessionRef.current = {
      startedAt: performance.now(),
      samples: [],
      smoother: createGazeSmoother(),
    };
  }, [recording]);

  /** Ends the current answer and returns its track (null if none started). */
  const finish = useCallback((): GazeTrack | null => {
    const session = sessionRef.current;
    sessionRef.current = null;
    if (!session) return null;
    return buildTrack(session.samples, performance.now() - session.startedAt);
  }, []);

  return { tracking, finish };
}
