import assert from "node:assert/strict";
import { test } from "node:test";
import { FIST, normalise, OPEN_HAND, readPose, type Point } from "../src/lib/hand";
import { allow } from "../src/lib/limit";
import { actionSchema, MAX_SENIORITY, seniority } from "../src/lib/types";

const toPoints = (flat: number[], turn = 0): Point[] =>
  Array.from({ length: 21 }, (_, i) => {
    const [x, y] = [flat[i * 2] * 0.1, flat[i * 2 + 1] * 0.1];
    return { x: 0.5 + x * Math.cos(turn) - y * Math.sin(turn), y: 0.5 + x * Math.sin(turn) + y * Math.cos(turn) };
  });

test("tells a palm from a fist", () => {
  assert.equal(readPose(toPoints(OPEN_HAND)), "palm");
  assert.equal(readPose(toPoints(FIST)), "fist");
});

test("a slightly tilted hand still counts, a sideways or upside-down one does not", () => {
  assert.equal(readPose(toPoints(OPEN_HAND, 0.5)), "palm");
  assert.equal(readPose(toPoints(OPEN_HAND, Math.PI / 2)), null);
  assert.equal(readPose(toPoints(OPEN_HAND, Math.PI)), null);
});

test("no hand is not a pose", () => assert.equal(readPose([]), null));

test("what leaves the device is centred, scaled and always accepted by the server", () => {
  const near = normalise(toPoints(OPEN_HAND));
  const far = normalise(toPoints(OPEN_HAND).map((p) => ({ x: p.x * 0.4 + 0.1, y: p.y * 0.4 + 0.3 })));
  near.forEach((n, i) => assert.ok(Math.abs(n - far[i]) < 0.02));
  assert.ok(near.every((n) => n >= -5 && n <= 5));
});

test("the API takes hands and nothing else", () => {
  const id = "3f0d2c1e-8a4b-4c6d-9e2f-1a2b3c4d5e6f";
  const lower = { action: "lower", fiveId: id, handId: id };
  assert.ok(actionSchema.safeParse(lower).success);
  assert.ok(!actionSchema.safeParse({ ...lower, fiveId: "' || true" }).success);
  assert.ok(!actionSchema.safeParse({ action: "claim", fiveId: id }).success);
  assert.ok(!actionSchema.safeParse({ action: "clap", fiveId: id, handId: id, claps: 1e6 }).success);
});

test("seniority never exceeds what Inngest accepts", () => {
  assert.equal(seniority(0), 0);
  assert.equal(seniority(1), 120);
  assert.equal(seniority(99), MAX_SENIORITY);
});

test("one visitor runs out of requests, then gets them back, without affecting anybody else", () => {
  const start = 1_000_000;
  const allowed = Array.from({ length: 80 }, () => allow("a", start)).filter(Boolean).length;
  assert.equal(allowed, 60);
  assert.ok(allow("b", start));
  assert.ok(allow("a", start + 1000));
});
