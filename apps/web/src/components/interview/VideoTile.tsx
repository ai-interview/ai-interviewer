"use client";

import { useEffect, useRef, type ReactNode } from "react";

type VideoTileProps = {
  label: string;
  stream?: MediaStream | null;
  mirrored?: boolean;
  placeholder: ReactNode;
  badge?: ReactNode;
  /** Darkens the preview so it's less distracting. Only the visible video changes. */
  dimmed?: boolean;
  /** Drawn over the video (only while a stream is showing). */
  overlay?: ReactNode;
  /** Extra classes for the tile, e.g. to fill a container instead of keeping 16:9. */
  className?: string;
};

export function VideoTile({
  label,
  stream,
  mirrored,
  placeholder,
  badge,
  dimmed,
  overlay,
  className = "",
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream ?? null;
  }, [stream]);

  return (
    <div
      className={`relative aspect-video overflow-hidden rounded-2xl bg-ink ring-1 ring-white/10 ${className}`}
    >
      {stream ? (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover motion-safe:transition-[filter] motion-safe:duration-300 ${mirrored ? "-scale-x-100" : ""} ${dimmed ? "brightness-[0.3] saturate-50" : ""}`}
          />
          {overlay}
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          {placeholder}
        </div>
      )}

      <span className="absolute bottom-3 left-3 rounded-md bg-black/60 px-2 py-1 text-xs font-medium text-white">
        {label}
      </span>
      {badge && <div className="absolute top-3 left-3">{badge}</div>}
    </div>
  );
}
