import { z } from "zod";

export const CORRIDORS = ["east", "west", "cafeteria"] as const;
export type Corridor = (typeof CORRIDORS)[number];
export const CORRIDOR_NAMES: Record<Corridor, string> = {
  east: "the East Corridor",
  west: "the West Corridor",
  cafeteria: "the Cafeteria",
};

export const ZONES = ["up_high", "down_low"] as const;
export type Zone = (typeof ZONES)[number];

const id = z.uuid();

/** 21 hand points as [x0, y0, x1, y1, …], centred on the palm, one palm length = 1. */
export const pointsSchema = z.array(z.number().min(-5).max(5)).length(42);
export const poseSchema = z.enum(["palm", "fist"]);
export type Pose = z.infer<typeof poseSchema>;

/** The only things a browser may ask for. */
export const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("wobble"),
    fiveId: id,
    handId: id,
    pose: poseSchema,
    points: pointsSchema,
    wobbles: z.number().int().min(1).max(999),
    raisedAt: z.number().int().positive(),
    timesLeftHanging: z.number().int().min(0).max(99),
  }),
  z.object({ action: z.literal("lower"), fiveId: id, handId: id }),
  z.object({
    action: z.literal("offer"),
    fiveId: id,
    byHandId: id,
    byFiveId: id.nullable(),
    by: z.enum(["human", "mechanical"]),
    points: pointsSchema,
  }),
  z.object({ action: z.literal("contact"), fiveId: id, hit: z.boolean() }),
  z.object({ action: z.literal("clap"), fiveId: id, handId: id, claps: z.number().int().min(1).max(20) }),
  z.object({
    action: z.literal("hello"),
    to: z.union([z.strictObject({ hand: id }), z.strictObject({ corridor: z.enum(CORRIDORS) })]),
  }),
]);
export type Action = z.infer<typeof actionSchema>;

/** Something the machine wants the page to do, sent along with a note. */
export const cueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("filed") }),
  z.object({ kind: z.literal("refused") }),
  z.object({ kind: z.literal("searching") }),
  z.object({
    kind: z.literal("matched"),
    role: z.enum(["lead", "partner"]),
    partner: z.enum(["human", "mechanical"]),
    points: pointsSchema,
  }),
  z.object({ kind: z.literal("instruct"), zone: z.enum(ZONES) }),
  z.object({ kind: z.literal("windup"), seconds: z.number() }),
  z.object({ kind: z.literal("smack"), inMs: z.number() }),
  z.object({ kind: z.literal("applause"), claps: z.number() }),
  z.object({ kind: z.literal("ask") }),
  z.object({ kind: z.literal("receipt"), seconds: z.number() }),
]);
export type Cue = z.infer<typeof cueSchema>;

export const noteSchema = z.object({
  id: z.string(),
  fiveId: z.string(),
  runId: z.string(),
  /** Which of the twelve lessons this note is evidence for. */
  days: z.array(z.number().int().min(1).max(12)),
  dept: z.string(),
  line: z.string(),
  at: z.number(),
  cue: cueSchema.optional(),
});
export type Note = z.infer<typeof noteSchema>;

export const callSchema = z.object({
  id: z.string(),
  fiveId: z.string(),
  raisedAt: z.number(),
  corridor: z.enum(CORRIDORS),
});
export type Call = z.infer<typeof callSchema>;

/** Proof that a live connection actually delivers. */
export const helloSchema = z.object({ at: z.number() });

export const MAX_SENIORITY = 600;
/** Each time you were left hanging moves you up to two minutes ahead in the queue. */
export const seniority = (timesLeftHanging: number) => Math.min(MAX_SENIORITY, timesLeftHanging * 120);
