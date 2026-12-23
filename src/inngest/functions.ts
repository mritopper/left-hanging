import { randomInt } from "node:crypto";
import { experiment, NonRetriableError } from "inngest";
import { createScorer } from "inngest/experimental";
import { z } from "zod";
import { CORRIDOR_NAMES, CORRIDORS, type Cue, type Zone } from "@/lib/types";
import { MECHANICAL_HAND } from "@/lib/hand";
import { corridorChannel, handChannel } from "./channels";
import { inngest } from "./client";
import {
  aimRequested,
  contactReported,
  corridorKnock,
  crowdClapped,
  handClaimed,
  handLowered,
  handRaised,
  handWobbled,
  palmOffered,
  smackRequested,
} from "./events";

const SEARCH_ROUNDS = 2;
const SEARCH_SECONDS = 6;
const WIND_UP_SECONDS = 3;
const SMACK_LEAD_MS = 900;
const SMACKS_PER_10S = Number(process.env.SMACKS_PER_10S ?? 12);

type Report = {
  fiveId: string;
  runId: string;
  key: string; // stable per message, so a retried publish is shown once
  days?: number[];
  dept: string;
  line: string;
  cue?: Cue;
};

/** Tell one or more hands what just happened. Always called from inside a step. */
async function report(handIds: string[], { key, days = [], ...note }: Report) {
  await Promise.all(
    [...new Set(handIds)].map((handId) =>
      inngest.realtime.publish(handChannel(handId).note, {
        ...note,
        days,
        id: `${note.fiveId}:${key}`,
        at: Date.now(),
      }),
    ),
  );
}

const seconds = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;

// Day 8 · Debounce. Nobody holds a hand still, so wait for one quiet second and file it once.
export const fileHand = inngest.createFunction(
  {
    id: "file-hand",
    triggers: [handWobbled],
    debounce: { key: "event.data.fiveId", period: "1s", timeout: "5s" },
  },
  async ({ event, step, runId }) => {
    const hand = event.data;
    // Lowered before it was ever filed: the last event wins, and it says there is no hand.
    if (hand.pose === "gone") return { filed: false };

    await step.run("file", () =>
      report([hand.handId], {
        fiveId: hand.fiveId,
        runId,
        key: "filed",
        days: [8],
        dept: "Front Desk",
        line:
          hand.wobbles === 1
            ? "One wobble received. One hand on file."
            : `${hand.wobbles} wobbles received. Still only one hand on file.`,
        cue: { kind: "filed" },
      }),
    );
    await step.sendEvent("raise", handRaised.create(hand));
    return { filed: true, wobbles: hand.wobbles };
  },
);

// Day 3 · Invoke. The flakiest department gets its own function, so its problems stay its own.
// The misses are an act and never throw. A step that fails and retries holds its concurrency slot for
// about 30 seconds, and the free plan has five, so two hands with real errors froze the whole building.
export const departmentOfAim = inngest.createFunction(
  { id: "department-of-aim", retries: 10, triggers: [aimRequested] },
  async ({ event, step, runId }) => {
    const { fiveId, handId } = event.data;
    const targets = ["your forehead", "a houseplant", "your hand"];
    for (const [i, target] of targets.entries()) {
      const hit = i === targets.length - 1;
      await step.run(`take-aim-${i + 1}`, async () => {
        await report([handId], {
          fiveId,
          runId,
          key: `aim-${i}`,
          days: hit ? [3] : [],
          dept: "Department of Aim",
          line: hit
            ? `Hand located on attempt ${i + 1}. Nobody else was disturbed.`
            : `Aimed at ${target}. Trying again.`,
        });
        return { target };
      });
      if (!hit) await step.sleep(`compose-yourself-${i + 1}`, "1s");
    }
    return { attempts: targets.length };
  },
);

// Day 12 · Agent Evals. Credits the instruction that was given with whether hands actually met.
export const contactScorer = createScorer(
  inngest,
  { id: "score-contact", schema: z.object({ fiveId: z.string(), handId: z.string() }) },
  async ({ event, step, runId }) => {
    const { fiveId, handId } = event.data;
    // Deferred scorers start after the high five is over, so listen first and then ask.
    const [contact] = await Promise.all([
      step.waitForEvent("wait-for-contact", { event: contactReported, match: "data.fiveId", timeout: "30s" }),
      step.run("ask", () =>
        report([handId], {
          fiveId,
          runId,
          key: "ask",
          days: [12],
          dept: "Research",
          line: "Did your hands actually touch? This decides whether “up high” beats “down low”.",
          cue: { kind: "ask" },
        }),
      ),
    ]);
    if (contact === null) return null;
    return { name: "contact-made", value: contact.data.hit };
  },
);

// Day 7 · Throttling. So many smacks per ten seconds, building-wide.
export const performSmack = inngest.createFunction(
  {
    id: "perform-smack",
    triggers: [smackRequested],
    throttle: { limit: SMACKS_PER_10S, period: "10s" },
    priority: { run: "event.data.seniority" },
  },
  async ({ event, step, runId }) => {
    const { fiveId, handIds, askedAt } = event.data;
    return step.run("smack", async () => {
      const waited = Date.now() - askedAt;
      await report(handIds, {
        fiveId,
        runId,
        key: "smack",
        days: [7],
        dept: "Health & Safety",
        line: `Smack authorised after ${seconds(waited)}. Limit: ${SMACKS_PER_10S} per ten seconds.`,
        cue: { kind: "smack", inMs: SMACK_LEAD_MS },
      });
      return { waited };
    });
  },
);

export const arrangeHighFive = inngest.createFunction(
  {
    id: "arrange-high-five",
    triggers: [handRaised],
    priority: { run: "event.data.seniority" },
    // Day 5 · Cancel. Lower your hand and pretend you were fixing your hair.
    cancelOn: [
      {
        event: handLowered,
        if: "async.data.fiveId == event.data.fiveId && async.data.handId == event.data.handId",
      },
      { event: handClaimed, match: "data.fiveId" },
    ],
    // Day 2 · Fail fast, second half: tell the owner of the fist.
    onFailure: async ({ event, error, step }) => {
      const { fiveId, handId } = event.data.event.data;
      await step.run("refuse", () =>
        report([handId], {
          fiveId,
          runId: event.data.run_id,
          key: "refused",
          days: error.message.includes("fist") ? [2] : [],
          dept: "Reception",
          line: error.message,
          cue: { kind: "refused" },
        }),
      );
    },
  },
  async ({ event, step, group, defer, runId }) => {
    const hand = event.data;
    const { fiveId, handId } = hand;

    // Day 2 · Fail fast. A fist will still be a fist on the fourth try.
    await step.run("inspect", () => {
      if (hand.pose === "fist") {
        throw new NonRetriableError("That is a fist. Try the Fist Bump Department. No retries.");
      }
    });

    // Day 1 · Durable steps. This function is run again from the top after every pause below, and the
    // random number never changes, because the step that picked it only ever ran once.
    const file = await step.run("measure", async () => {
      const serial = randomInt(1000, 10000);
      await report([handId], {
        fiveId,
        runId,
        key: `measured-${serial}`,
        dept: "Measurements",
        line: `Hand No. ${serial}. Five fingers, as claimed.`,
      });
      return { serial };
    });
    await step.run("print-glove", () =>
      report([handId], {
        fiveId,
        runId,
        key: "glove-jammed",
        dept: "Glove Printing",
        line: "The printer has jammed.",
      }),
    );
    await step.sleep("turn-printer-off-and-on", "1s");
    await step.run("print-glove-again", () =>
      report([handId], {
        fiveId,
        runId,
        key: "glove-printed",
        days: [1],
        dept: "Glove Printing",
        line: `Unjammed. Glove printed for hand No. ${file.serial}. It was not measured again.`,
      }),
    );

    await step.invoke("aim", { function: departmentOfAim, data: { fiveId, handId } });

    await step.run("open-search", () =>
      report([handId], {
        fiveId,
        runId,
        key: "searching",
        dept: "Search Party",
        line: "Looking for somebody else with a hand.",
        cue: { kind: "searching" },
      }),
    );

    // Days 4 and 9 · Knock on every corridor at once, then wait for a human.
    let palm: { by: "human" | "mechanical"; byHandId: string; byFiveId: string | null; points: number[] } | null =
      null;
    for (let round = 1; round <= SEARCH_ROUNDS && !palm; round++) {
      const sentAt = await step.run(`note-time-${round}`, () => Date.now());
      const [offer] = await Promise.all([
        step.waitForEvent(`wait-for-palm-${round}`, {
          event: palmOffered,
          match: "data.fiveId",
          timeout: `${SEARCH_SECONDS}s`,
        }),
        step.sendEvent(
          `fan-out-${round}`,
          CORRIDORS.map((corridor) =>
            corridorKnock.create({
              fiveId,
              handId,
              corridor,
              round,
              sentAt,
              raisedAt: hand.raisedAt,
              seniority: hand.seniority,
            }),
          ),
        ),
      ]);
      palm = offer?.data ?? null;
    }

    const human = palm?.by === "human";
    const partnerFiveId = human ? palm?.byFiveId : null;
    // Their hand is spoken for now, so call off the search they had going for themselves.
    if (partnerFiveId) await step.sendEvent("claim", handClaimed.create({ fiveId: partnerFiveId }));

    const handIds = human && palm ? [handId, palm.byHandId] : [handId];
    await step.run("introduce", async () => {
      const partner = human ? "human" : "mechanical";
      await report([handId], {
        fiveId,
        runId,
        key: "matched",
        days: [4],
        dept: "Search Party",
        line: human
          ? "A human being has raised a hand for you."
          : palm
            ? "You settled for the mechanical hand. It is honoured."
            : `Waited ${SEARCH_ROUNDS * SEARCH_SECONDS} seconds. No humans. Sending the mechanical hand.`,
        cue: { kind: "matched", role: "lead", partner, points: human && palm ? palm.points : MECHANICAL_HAND },
      });
      if (human && palm) {
        await report([palm.byHandId], {
          fiveId,
          runId,
          key: "matched",
          days: [4],
          dept: "Search Party",
          line: "Somebody was left hanging, and you put your hand up. Thank you.",
          cue: { kind: "matched", role: "partner", partner, points: hand.points },
        });
      }
    });

    // Day 12 · Agent Evals. Which instruction ends in actual contact?
    const say = (zone: Zone, line: string) => () =>
      step.run(`say-${zone}`, () =>
        report(handIds, {
          fiveId,
          runId,
          key: "instruct",
          days: [12],
          dept: "Research",
          line: `${line} You are in experiment group “${zone === "up_high" ? "up high" : "down low"}”.`,
          cue: { kind: "instruct", zone },
        }).then(() => zone),
      );
    const { result: zone, experimentRef } = await group.experiment("instruction", {
      variants: {
        up_high: say("up_high", "Up high!"),
        down_low: say("down_low", "Down low!"),
      },
      select: experiment.weighted({ up_high: 50, down_low: 50 }),
    });
    await step.score("score-partner", { name: "partner-was-human", value: human });
    defer("score-contact", { function: contactScorer, data: { fiveId, handId }, experiment: experimentRef });

    // Day 5 · Sleep. Lowering your hand during this cancels the run.
    await step.run("announce-wind-up", () =>
      report(handIds, {
        fiveId,
        runId,
        key: "windup",
        days: [5],
        dept: "Choreography",
        line: `Winding up for ${WIND_UP_SECONDS} seconds. Lower your hand now and we never saw it.`,
        cue: { kind: "windup", seconds: WIND_UP_SECONDS },
      }),
    );
    await step.sleep("wind-up", `${WIND_UP_SECONDS}s`);

    const askedAt = await step.run("ask-permission", () => Date.now());
    await step.invoke("smack", {
      function: performSmack,
      data: { fiveId, handIds, seniority: hand.seniority, askedAt },
    });

    // Day 11 · The staff clap one at a time. Accounts will add it up.
    await step.sendEvent(
      "staff-applause",
      Array.from({ length: 5 }, () => crowdClapped.create({ fiveId, handIds, claps: 1 })),
    );
    return step.run("file-receipt", async () => {
      const took = (Date.now() - hand.raisedAt) / 1000;
      await report(handIds, {
        fiveId,
        runId,
        key: "receipt",
        dept: "Records",
        line: "High five complete. Please lower your hand.",
        cue: { kind: "receipt", seconds: took },
      });
      return { partner: human ? "human" : "mechanical", zone, serial: file.serial };
    });
  },
);

// Days 6, 9 and 10 · One run per corridor, one knock at a time in each, longest-suffering first.
export const knockOnCorridor = inngest.createFunction(
  {
    id: "knock-on-corridor",
    triggers: [corridorKnock],
    concurrency: [{ limit: 5 }, { key: "event.data.corridor", limit: 1 }],
    priority: { run: "event.data.seniority" },
  },
  async ({ event, step, runId }) => {
    const { fiveId, handId, corridor, round, raisedAt, sentAt, seniority } = event.data;
    const place = CORRIDOR_NAMES[corridor];
    return step.run("knock", async () => {
      const waited = Date.now() - sentAt;
      await inngest.realtime.publish(corridorChannel(corridor).call, {
        id: `${fiveId}:${round}`,
        fiveId,
        raisedAt,
        corridor,
      });
      const line =
        seniority > 0
          ? `You have been left hanging before, so ${place} heard about you first.`
          : round === 1
            ? `Knocked on ${place}. One knock at a time, ${seconds(waited)} in line.`
            : `Knocked on ${place} again, louder.`;
      await report([handId], {
        fiveId,
        runId,
        key: `knock-${corridor}-${round}`,
        days: seniority > 0 ? [6, 9, 10] : [6, 9],
        dept: "Search Party",
        line,
      });
      return { corridor, waited };
    });
  },
);

// Day 11 · Batching. Many claps, one round of applause.
export const roundOfApplause = inngest.createFunction(
  {
    id: "round-of-applause",
    triggers: [crowdClapped],
    // Five is the most the free plan allows in one batch.
    batchEvents: { maxSize: 5, timeout: "2s", key: "event.data.fiveId" },
  },
  async ({ events, step, runId }) =>
    step.run("applaud", async () => {
      const claps = events.reduce((sum, e) => sum + e.data.claps, 0);
      const { fiveId } = events[0].data;
      await report(
        events.flatMap((e) => e.data.handIds),
        {
          fiveId,
          runId,
          key: `applause-${runId}`,
          days: [11],
          dept: "Accounts",
          line: `${claps} ${claps === 1 ? "clap" : "claps"} in ${events.length} ${events.length === 1 ? "envelope" : "envelopes"}, delivered as one round of applause.`,
          cue: { kind: "applause", claps },
        },
      );
      return { claps, envelopes: events.length };
    }),
);

export const functions = [
  fileHand,
  arrangeHighFive,
  departmentOfAim,
  knockOnCorridor,
  performSmack,
  contactScorer,
  roundOfApplause,
];
