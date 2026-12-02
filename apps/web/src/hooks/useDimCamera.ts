"use client";

import { useCallback, useSyncExternalStore } from "react";

// A comfort setting, so it's remembered per browser rather than in the profile.
const KEY = "hirevue:dim-camera";
const listeners = new Set<() => void>();
// Used when storage is blocked (private windows, site data off), so the
// switch still works for this visit.
let fallback = false;

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keeps other tabs in step too.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read() {
  try {
    const stored = localStorage.getItem(KEY);
    return stored === null ? fallback : stored === "1";
  } catch {
    return fallback;
  }
}

/** Whether the camera preview is dimmed, and a toggle that remembers the choice. */
export function useDimCamera() {
  const dimmed = useSyncExternalStore(subscribe, read, () => false);

  const toggle = useCallback(() => {
    fallback = !read();
    try {
      localStorage.setItem(KEY, fallback ? "1" : "0");
    } catch {
      // Not saved; the in-memory value still holds for this visit.
    }
    listeners.forEach((listener) => listener());
  }, []);

  return [dimmed, toggle] as const;
}
