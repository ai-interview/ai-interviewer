"use client";

import { useEffect, useRef, type ReactNode } from "react";

type VideoTileProps = {
  label: string;
  stream?: MediaStream | null;
  mirrored?: boolean;
  placeholder: ReactNode;
  badge?: ReactNode;
  /** Drawn over the video (only while a stream is showing). */
  overlay?: ReactNode;
};

export function VideoTile({
  label,
  stream,
  mirrored,
  placeholder,
  badge,
  overlay,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream ?? null;
  }, [stream]);

  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl bg-zinc-900 ring-1 ring-white/10">
      {stream ? (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${mirrored ? "-scale-x-100" : ""}`}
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
