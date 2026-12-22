import type { Pose } from "./types";

export type Point = { x: number; y: number };

const WRIST = 0;
const MIDDLE_KNUCKLE = 9;
/** [middle joint, tip] of the four fingers. The thumb is a poor witness. */
const FINGERS = [
  [6, 8],
  [10, 12],
  [14, 16],
  [18, 20],
] as const;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Open palm, fist, or neither. Expects points in square units (x already multiplied by the
 * frame's aspect ratio). Only upright hands count, so a hand resting on a desk is left alone.
 */
export function readPose(points: Point[]): Pose | null {
  if (points.length !== 21) return null;
  const wrist = points[WRIST];
  const palm = dist(wrist, points[MIDDLE_KNUCKLE]);
  if (palm === 0 || wrist.y - points[MIDDLE_KNUCKLE].y < palm * 0.5) return null;
  const straight = FINGERS.filter(
    ([joint, tip]) => dist(points[tip], wrist) > dist(points[joint], wrist) * 1.12,
  ).length;
  if (straight === 4) return "palm";
  if (straight === 0) return "fist";
  return null;
}

/** Centre on the palm and scale so one palm length is 1. This is all that leaves the device. */
export function normalise(points: Point[]): number[] {
  const wrist = points[WRIST];
  const knuckle = points[MIDDLE_KNUCKLE];
  const cx = (wrist.x + knuckle.x) / 2;
  const cy = (wrist.y + knuckle.y) / 2;
  const scale = dist(wrist, knuckle) || 1;
  const fit = (n: number) => Math.round(Math.max(-5, Math.min(5, n)) * 100) / 100;
  return points.flatMap((p) => [fit((p.x - cx) / scale), fit((p.y - cy) / scale)]);
}

// prettier-ignore
export const OPEN_HAND: number[] = [
  0, 0.5,
  0.3, 0.32, 0.55, 0.08, 0.74, -0.16, 0.92, -0.36,
  0.3, -0.42, 0.38, -0.84, 0.43, -1.1, 0.47, -1.34,
  0.02, -0.5, 0.03, -0.98, 0.04, -1.28, 0.04, -1.54,
  -0.24, -0.44, -0.3, -0.88, -0.34, -1.16, -0.37, -1.4,
  -0.46, -0.28, -0.6, -0.6, -0.69, -0.82, -0.77, -1.02,
];

// prettier-ignore
export const FIST: number[] = [
  0, 0.5,
  0.3, 0.34, 0.46, 0.1, 0.34, -0.08, 0.12, -0.06,
  0.3, -0.42, 0.34, -0.62, 0.32, -0.36, 0.28, -0.18,
  0.02, -0.5, 0.03, -0.7, 0.03, -0.4, 0.02, -0.2,
  -0.24, -0.44, -0.27, -0.62, -0.25, -0.36, -0.22, -0.18,
  -0.46, -0.28, -0.5, -0.46, -0.46, -0.24, -0.4, -0.1,
];

/** Same shape, dead straight, because it is a machine. */
export const MECHANICAL_HAND = OPEN_HAND;

export const mirror = (points: number[]) => points.map((n, i) => (i % 2 === 0 ? -n : n));
