"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Turns the user's webcam on and off. Video only; audio is captured separately.
 * With `autoStart`, the camera turns on as soon as the component mounts.
 */
export function useCamera(autoStart = false) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(autoStart);
  const streamRef = useRef<MediaStream | null>(null);
  // Bumped by every start/stop so a getUserMedia call that settles late is discarded.
  const requestRef = useRef(0);

  const stop = useCallback(() => {
    requestRef.current++;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
  }, []);

  // Only sets state after the browser answers, so effects can call it directly.
  const acquire = useCallback(async (request: number) => {
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (request !== requestRef.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = media;
      setStream(media);
    } catch (e) {
      if (request !== requestRef.current) return;
      setError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Camera permission was denied."
          : "Couldn't start the camera.",
      );
    } finally {
      if (request === requestRef.current) setStarting(false);
    }
  }, []);

  const toggle = useCallback(() => {
    if (streamRef.current) {
      stop();
      return;
    }
    setError(null);
    setStarting(true);
    void acquire(++requestRef.current);
  }, [acquire, stop]);

  useEffect(() => {
    if (autoStart) void acquire(++requestRef.current);
    return stop;
  }, [autoStart, acquire, stop]);

  return { stream, isOn: stream !== null, starting, error, toggle };
}
