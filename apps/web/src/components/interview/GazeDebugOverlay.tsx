"use client";

import { useEffect, useRef } from "react";

import type { FaceFrame } from "@/hooks/useFaceLandmarks";
import { EYES } from "@/lib/gaze/features";

const IRIS_RING = [469, 470, 471, 472, 474, 475, 476, 477];

/**
 * Draws face landmarks over the camera preview. Matches the preview's
 * `object-cover` crop and mirroring so points line up with the face.
 */
export function GazeDebugOverlay({
  frame,
  mirrored,
}: {
  frame: FaceFrame | null;
  mirrored?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = canvas.clientWidth;
    const cssHeight = canvas.clientHeight;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const landmarks = frame?.landmarks;
    if (!frame || !landmarks || !frame.width || !frame.height) return;

    // Same math as CSS object-fit: cover.
    const scale = Math.max(cssWidth / frame.width, cssHeight / frame.height);
    const offsetX = (cssWidth - frame.width * scale) / 2;
    const offsetY = (cssHeight - frame.height * scale) / 2;
    const toCanvas = (i: number) => ({
      x: offsetX + landmarks[i].x * frame.width * scale,
      y: offsetY + landmarks[i].y * frame.height * scale,
    });
    const dot = (i: number, radius: number, color: string) => {
      const { x, y } = toCanvas(i);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    for (let i = 0; i < Math.min(landmarks.length, 468); i++) {
      dot(i, 0.8, "rgba(255, 255, 255, 0.25)");
    }
    for (const i of IRIS_RING) dot(i, 1.2, "rgba(52, 211, 153, 0.8)");
    for (const eye of Object.values(EYES)) {
      dot(eye.from, 2.5, "rgb(251, 191, 36)");
      dot(eye.to, 2.5, "rgb(251, 191, 36)");
      dot(eye.iris, 3, "rgb(52, 211, 153)");
    }
  }, [frame]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 h-full w-full ${
        mirrored ? "-scale-x-100" : ""
      }`}
      aria-hidden
    />
  );
}
