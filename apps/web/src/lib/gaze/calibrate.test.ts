import { describe, expect, it } from "vitest";

import { calibrationCenter, parseGazeCalibration } from "./calibrate";
import { classifyGaze } from "./classify";
import type { GazeFeatures } from "./features";

function features({
  yaw = 0,
  pitch = 0,
  irisX = 0,
  irisY = 0,
  blink = 0.1,
} = {}): GazeFeatures {
  return {
    head: { yaw, pitch, roll: 0 },
    iris: { x: irisX, y: irisY },
    blendshapes: { x: 0, y: 0 },
    blink,
  };
}

describe("calibrationCenter", () => {
  it("returns the median of each reading", () => {
    const frames = [
      features({ yaw: 10, pitch: -2, irisX: 0.05, irisY: -0.1 }),
      features({ yaw: 12, pitch: -4, irisX: 0.07, irisY: -0.08 }),
      features({ yaw: 11, pitch: -3, irisX: 0.06, irisY: -0.09 }),
    ];
    expect(calibrationCenter(frames, 3)).toEqual({
      yaw: 11,
      pitch: -3,
      irisX: 0.06,
      irisY: -0.09,
    });
  });

  it("ignores a short glance away", () => {
    const frames = [
      ...Array.from({ length: 8 }, () => features({ yaw: 15 })),
      features({ yaw: -30 }),
      features({ yaw: -30 }),
    ];
    expect(calibrationCenter(frames, 3)?.yaw).toBe(15);
  });

  it("skips frames with no face or mid-blink", () => {
    const frames = [
      features({ yaw: 5 }),
      features({ yaw: 5 }),
      null,
      features({ yaw: 40, blink: 0.9 }),
    ];
    expect(calibrationCenter(frames, 2)?.yaw).toBe(5);
    expect(calibrationCenter(frames, 3)).toBeNull();
  });

  it("makes the calibrated pose count as camera", () => {
    // A side-mounted camera: looking at it means turning well to one side.
    const atCamera = features({ yaw: 20, pitch: 4, irisX: 0.1, irisY: -0.05 });
    expect(classifyGaze(atCamera)).toBe("away");
    const center = calibrationCenter([atCamera], 1)!;
    expect(classifyGaze(atCamera, center)).toBe("camera");
  });
});

describe("parseGazeCalibration", () => {
  const valid = {
    center: { yaw: 1, pitch: -2, irisX: 0.01, irisY: -0.08 },
    calibratedAt: "2026-11-03T12:00:00.000Z",
  };

  it("accepts a stored calibration", () => {
    expect(parseGazeCalibration(valid)).toEqual(valid);
  });

  it("rejects missing or malformed values", () => {
    expect(parseGazeCalibration(null)).toBeNull();
    expect(parseGazeCalibration({ center: valid.center })).toBeNull();
    expect(
      parseGazeCalibration({ ...valid, center: { ...valid.center, yaw: "1" } }),
    ).toBeNull();
    expect(
      parseGazeCalibration({ ...valid, center: { yaw: 1, pitch: 2 } }),
    ).toBeNull();
  });
});
