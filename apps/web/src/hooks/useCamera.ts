"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Turns the user's webcam on and off. Video only; audio is captured separately. */
export function useCamera() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setStarting(true);
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = media;
      setStream(media);
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Camera permission was denied."
          : "Couldn't start the camera.",
      );
    } finally {
      setStarting(false);
    }
  }, []);

  const toggle = useCallback(() => {
    if (streamRef.current) stop();
    else void start();
  }, [start, stop]);

  useEffect(() => stop, [stop]);

  return { stream, isOn: stream !== null, starting, error, toggle };
}
