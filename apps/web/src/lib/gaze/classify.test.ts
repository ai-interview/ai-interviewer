import { describe, expect, it } from "vitest";

import {
  classifyAngles,
  classifyGaze,
  createGazeSmoother,
  eyeAngle,
  gazeAngles,
} from "./classify";
import { DEFAULT_CENTER } from "./config";
import type { GazeFeatures } from "./features";

/** Features for a gaze offset from DEFAULT_CENTER. */
function features({
  yaw = 0,
  pitch = 0,
  irisX = 0,
  irisY = 0,
  blink = 0.1,
} = {}): GazeFeatures {
  return {
    head: {
      yaw: DEFAULT_CENTER.yaw + yaw,
      pitch: DEFAULT_CENTER.pitch + pitch,
      roll: 0,
    },
    iris: { x: DEFAULT_CENTER.irisX + irisX, y: DEFAULT_CENTER.irisY + irisY },
    blendshapes: { x: 0, y: 0 },
    blink,
  };
}

describe("eyeAngle", () => {
  it("is zero for a centered iris and symmetric", () => {
    expect(eyeAngle(0)).toBe(0);
    expect(eyeAngle(0.1)).toBeCloseTo(-eyeAngle(-0.1));
  });

  it("maps a 0.2 eye-width offset to 30° (asin 0.5)", () => {
    expect(eyeAngle(0.2)).toBeCloseTo(30);
  });

  it("clamps impossible offsets instead of returning NaN", () => {
    expect(eyeAngle(5)).toBeCloseTo(90);
  });
});

describe("gazeAngles", () => {
  it("adds head and eye rotation", () => {
    const { h, v } = gazeAngles(features({ yaw: 10, irisX: 0.2, pitch: 5 }));
    expect(h).toBeCloseTo(40);
    expect(v).toBeCloseTo(5);
  });

  it("lets the eyes cancel a head turn", () => {
    const { h } = gazeAngles(features({ yaw: 30, irisX: -0.2 }));
    expect(h).toBeCloseTo(0);
  });
});

describe("classifyAngles", () => {
  it.each([
    [{ h: 0, v: 0 }, "camera"],
    [{ h: 5, v: -5 }, "camera"],
    [{ h: 12, v: 4 }, "screen"], // side of the screen
    [{ h: 0, v: 10 }, "screen"], // just below the camera
    [{ h: -21, v: 7 }, "away"], // past the screen edge
    [{ h: 2, v: 17 }, "away"], // down at the desk
    [{ h: 0, v: -10 }, "away"], // above the camera
  ] as const)("%o is %s", (angles, expected) => {
    expect(classifyAngles(angles)).toBe(expected);
  });
});

describe("classifyGaze", () => {
  it("reports no_face when there is no face", () => {
    expect(classifyGaze(null)).toBe("no_face");
  });

  it("returns null mid-blink so the previous state is kept", () => {
    expect(classifyGaze(features({ yaw: 40, blink: 0.8 }))).toBeNull();
  });

  it("classifies from head and eyes together", () => {
    expect(classifyGaze(features())).toBe("camera");
    // Head faces the camera but the eyes look well to the side.
    expect(classifyGaze(features({ irisX: -0.15 }))).toBe("away");
  });
});

describe("createGazeSmoother", () => {
  it("takes the first reading immediately", () => {
    const smooth = createGazeSmoother(300);
    expect(smooth(0, "camera")).toBe("camera");
  });

  it("ignores changes shorter than the minimum duration", () => {
    const smooth = createGazeSmoother(300);
    smooth(0, "camera");
    expect(smooth(100, "away")).toBe("camera");
    expect(smooth(200, "away")).toBe("camera");
    expect(smooth(300, "camera")).toBe("camera");
    // The interrupted glance doesn't carry over to a later one.
    expect(smooth(400, "away")).toBe("camera");
    expect(smooth(600, "away")).toBe("camera");
  });

  it("switches once a new state has held long enough", () => {
    const smooth = createGazeSmoother(300);
    smooth(0, "camera");
    smooth(100, "away");
    expect(smooth(399, "away")).toBe("camera");
    expect(smooth(400, "away")).toBe("away");
  });

  it("holds the current state through blinks", () => {
    const smooth = createGazeSmoother(300);
    smooth(0, "screen");
    expect(smooth(100, null)).toBe("screen");
    expect(smooth(200, null)).toBe("screen");
  });

  it("returns null until there has been a reading", () => {
    const smooth = createGazeSmoother(300);
    expect(smooth(0, null)).toBeNull();
  });
});
