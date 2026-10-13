import type { Matrix, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { describe, expect, it } from "vitest";

import {
  blendshapeGaze,
  EYES,
  extractFeatures,
  headPoseFromMatrix,
  irisOffset,
} from "./features";

const DEG = Math.PI / 180;

type Mat3 = number[][];
const mul = (a: Mat3, b: Mat3): Mat3 =>
  a.map((row) =>
    b[0].map((_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0)),
  );
const rotX = (t: number): Mat3 => [
  [1, 0, 0],
  [0, Math.cos(t), -Math.sin(t)],
  [0, Math.sin(t), Math.cos(t)],
];
const rotY = (t: number): Mat3 => [
  [Math.cos(t), 0, Math.sin(t)],
  [0, 1, 0],
  [-Math.sin(t), 0, Math.cos(t)],
];
const rotZ = (t: number): Mat3 => [
  [Math.cos(t), -Math.sin(t), 0],
  [Math.sin(t), Math.cos(t), 0],
  [0, 0, 1],
];

/** 4x4 column-major pose matrix, like MediaPipe's, with a translation. */
function poseMatrix(yaw: number, pitch: number, roll: number): Matrix {
  const r = mul(mul(rotY(yaw * DEG), rotX(pitch * DEG)), rotZ(roll * DEG));
  const translation = [1.5, -2, -45];
  const data: number[] = [];
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      if (col === 3) data.push(row === 3 ? 1 : translation[row]);
      else data.push(row === 3 ? 0 : r[row][col]);
    }
  }
  return { rows: 4, columns: 4, data };
}

function point(x: number, y: number): NormalizedLandmark {
  return { x, y, z: 0, visibility: 0 };
}

describe("headPoseFromMatrix", () => {
  it("returns zeros for the identity pose", () => {
    const pose = headPoseFromMatrix(poseMatrix(0, 0, 0));
    expect(pose.yaw).toBeCloseTo(0);
    expect(pose.pitch).toBeCloseTo(0);
    expect(pose.roll).toBeCloseTo(0);
  });

  it.each([
    [20, 0, 0],
    [0, -15, 0],
    [0, 0, 10],
    [-25, 12, -8],
    [35, -20, 5],
  ])("recovers yaw=%d pitch=%d roll=%d", (yaw, pitch, roll) => {
    const pose = headPoseFromMatrix(poseMatrix(yaw, pitch, roll));
    expect(pose.yaw).toBeCloseTo(yaw, 6);
    expect(pose.pitch).toBeCloseTo(pitch, 6);
    expect(pose.roll).toBeCloseTo(roll, 6);
  });
});

describe("irisOffset", () => {
  const eye = { from: 0, to: 1, iris: 2 };

  it("is zero when the iris is midway between the corners", () => {
    const offset = irisOffset(
      [point(0.4, 0.5), point(0.5, 0.5), point(0.45, 0.5)],
      eye,
      1280,
      720,
    );
    expect(offset.x).toBeCloseTo(0);
    expect(offset.y).toBeCloseTo(0);
  });

  it("measures in eye widths, +x toward image right and +y down", () => {
    const offset = irisOffset(
      [point(0.4, 0.5), point(0.5, 0.5), point(0.47, 0.51)],
      eye,
      1000,
      1000,
    );
    expect(offset.x).toBeCloseTo(0.2);
    expect(offset.y).toBeCloseTo(0.1);
  });

  it("corrects for non-square frames", () => {
    // Eye is 100 px wide; the iris is 10 px below the corner line.
    const offset = irisOffset(
      [point(0.4, 0.5), point(0.5, 0.5), point(0.45, 0.5 + 10 / 500)],
      eye,
      1000,
      500,
    );
    expect(offset.y).toBeCloseTo(0.1);
  });

  it("follows a tilted eye line", () => {
    // Corners on a 45° line; iris sits on that line, 3/4 of the way along.
    const offset = irisOffset(
      [point(0.4, 0.4), point(0.5, 0.5), point(0.475, 0.475)],
      eye,
      1000,
      1000,
    );
    expect(offset.x).toBeCloseTo(0.25);
    expect(offset.y).toBeCloseTo(0);
  });
});

describe("blendshapeGaze", () => {
  const categories = (scores: Record<string, number>) =>
    Object.entries(scores).map(([categoryName, score], index) => ({
      categoryName,
      score,
      index,
      displayName: "",
    }));

  it("treats left-eye-out and right-eye-in as looking to the user's left (+x)", () => {
    const { gaze } = blendshapeGaze(
      categories({ eyeLookOutLeft: 0.6, eyeLookInRight: 0.4 }),
    );
    expect(gaze.x).toBeCloseTo(0.5);
    expect(gaze.y).toBeCloseTo(0);
  });

  it("treats looking down as +y and reports the stronger blink", () => {
    const { gaze, blink } = blendshapeGaze(
      categories({
        eyeLookDownLeft: 0.5,
        eyeLookDownRight: 0.3,
        eyeLookUpLeft: 0.1,
        eyeBlinkLeft: 0.2,
        eyeBlinkRight: 0.7,
      }),
    );
    expect(gaze.y).toBeCloseTo(0.35);
    expect(blink).toBeCloseTo(0.7);
  });
});

describe("extractFeatures", () => {
  it("returns null when no face was found", () => {
    expect(
      extractFeatures(
        {
          faceLandmarks: [],
          faceBlendshapes: [],
          facialTransformationMatrixes: [],
        },
        1280,
        720,
      ),
    ).toBeNull();
  });

  it("averages both eyes", () => {
    const landmarks = Array.from({ length: 478 }, () => point(0, 0));
    landmarks[EYES.right.from] = point(0.4, 0.5);
    landmarks[EYES.right.to] = point(0.45, 0.5);
    landmarks[EYES.right.iris] = point(0.43, 0.5); // +0.1
    landmarks[EYES.left.from] = point(0.55, 0.5);
    landmarks[EYES.left.to] = point(0.6, 0.5);
    landmarks[EYES.left.iris] = point(0.585, 0.5); // +0.2

    const features = extractFeatures(
      {
        faceLandmarks: [landmarks],
        faceBlendshapes: [{ categories: [], headIndex: 0, headName: "" }],
        facialTransformationMatrixes: [poseMatrix(10, 0, 0)],
      },
      1280,
      720,
    );
    expect(features?.iris.x).toBeCloseTo(0.15);
    expect(features?.head.yaw).toBeCloseTo(10);
  });
});
