/**
 * Raises real hands against a running app and Inngest Dev Server, and checks what each primitive
 * actually did. Start `npm run dev` and `npm run engine` first. Takes about half a minute.
 *
 * Against a deployment: APP_URL=https://… npm run test:primitives
 * That skips the checks that need the Dev Server (priority, throttle, the scorer's own output).
 */
import { randomUUID as uuid } from "node:crypto";
import { Inngest } from "inngest";
import { subscribe } from "inngest/realtime";
import { FIST, OPEN_HAND } from "../src/lib/hand";
import type { Corridor, Note } from "../src/lib/types";

const APP = process.env.APP_URL ?? "http://localhost:3055";
const LOCAL = /localhost|127\.0\.0\.1/.test(APP);
const inngest = new Inngest({ id: "left-hanging-tests", isDev: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let visitor = 0;
class Hand {
  handId = uuid();
  fiveId = uuid();
  notes: Note[] = [];
  raisedAt = Date.now();
  ip = `test-${++visitor}`;
  private close?: () => void;

  async listen() {
    // Like the page: say hello, and redial if a connection opens but delivers nothing.
    for (let dial = 1; dial <= 6; dial++) {
      const token = await (await fetch(`${APP}/api/token?hand=${this.handId}`)).json();
      let answered = false;
      const sub = await subscribe(
        { channel: `hand:${this.handId}`, topics: ["note", "hello"], key: token.key, apiBaseUrl: token.apiBaseUrl },
        (m) => {
          if (m.topic === "hello") answered = true;
          else this.notes.push({ ...(m.data as Note), at: Date.now() });
        },
      );
      this.close = () => (sub as unknown as { close?: () => void }).close?.();
      await this.post({ action: "hello", to: { hand: this.handId } });
      for (let i = 0; i < 50 && !answered; i++) await sleep(50);
      if (answered) return this;
      console.log(`      a line opened but delivered nothing, redialling (${dial})`);
      this.close();
    }
    throw new Error("no working line after 6 tries");
  }
  async post(body: object) {
    const res = await fetch(`${APP}/api/hand`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": this.ip },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  }
  async raise({ wobbles = 1, pose = "palm" as "palm" | "fist", timesLeftHanging = 0 } = {}) {
    this.raisedAt = Date.now();
    for (let i = 1; i <= wobbles; i++) {
      await this.post({
        action: "wobble",
        fiveId: this.fiveId,
        handId: this.handId,
        pose,
        points: pose === "fist" ? FIST : OPEN_HAND,
        wobbles: i,
        raisedAt: this.raisedAt,
        timesLeftHanging,
      });
      if (i < wobbles) await sleep(200);
    }
  }
  lower = () => this.post({ action: "lower", fiveId: this.fiveId, handId: this.handId });
  offerTo = (other: Hand, by: "human" | "mechanical" = "human") =>
    this.post({
      action: "offer",
      fiveId: other.fiveId,
      byHandId: this.handId,
      byFiveId: by === "human" ? this.fiveId : null,
      by,
      points: OPEN_HAND,
    });
  cue = (kind: string) => this.notes.find((n) => n.cue?.kind === kind);
  async until(kind: string, ms = 45_000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const note = this.cue(kind);
      if (note) return note;
      await sleep(50);
    }
    throw new Error(`no "${kind}" within ${ms}ms; saw: ${this.notes.map((n) => n.line).join(" | ")}`);
  }
  lines = (part: string) => this.notes.filter((n) => n.line.includes(part));
  done = () => this.close?.();
}

const results: [string, boolean, string][] = [];
const check = (name: string, ok: boolean, detail: string) => {
  results.push([name, ok, detail]);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`);
};

async function runStatus(id: string) {
  const query = `{ run(runID: "${id}") { status output } }`;
  const res = await fetch("http://localhost:8288/v0/gql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const { data } = await res.json();
  const run = data?.run ?? {};
  const out = run.output ? await (await fetch(`http://localhost:8288/v1/runs/${id}`)).json() : {};
  return { status: String(run.status), output: JSON.stringify(out?.data?.output ?? run.output ?? "") };
}

async function alone() {
  const h = await new Hand().listen();
  await h.raise({ wobbles: 6 });
  await h.until("smack");
  await h.post({ action: "clap", fiveId: h.fiveId, handId: h.handId, claps: 7 });
  await h.until("applause");
  await h.until("receipt");
  await h.until("ask");
  await sleep(800);
  await h.post({ action: "contact", fiveId: h.fiveId, hit: true });
  await sleep(1500);
  const scorer = LOCAL && (await runStatus(h.notes.find((n) => n.cue?.kind === "ask")?.runId ?? ""));
  if (scorer) check("Day 12 scored", scorer.status === "COMPLETED" && scorer.output.includes("contact-made"), scorer.output);

  const filed = h.notes.filter((n) => n.cue?.kind === "filed");
  check("Day 8 debounce", filed.length === 1 && filed[0].line.startsWith("6 "), `6 wobbles, ${filed.length} filed`);
  const serials = h.lines("as claimed").map((n) => n.line.match(/\d+/)?.[0]);
  const jammed = h.lines("printer has jammed").length;
  const printed = h.lines("Glove printed")[0]?.line ?? "";
  check(
    "Day 1 durable steps",
    serials.length === 1 && jammed >= 1 && printed.includes(serials[0] as string),
    `measured ${serials.length}x (No. ${serials[0]}), same number after the printer jammed`,
  );
  const aims = h.notes.filter((n) => n.dept === "Department of Aim");
  const mainRun = h.lines("as claimed")[0]?.runId;
  check("Day 3 invoke", aims.length === 3 && aims[0].runId !== mainRun, `${aims.length} attempts in their own run`);
  const knocks = h.notes.filter((n) => n.days.includes(9));
  check(
    "Day 9 fan-out",
    new Set(knocks.map((n) => n.runId)).size === 6 ,
    `${new Set(knocks.map((n) => n.runId)).size} separate knock runs over 2 rounds`,
  );
  const waited = ((h.cue("matched")?.at ?? 0) - (h.cue("searching")?.at ?? 0)) / 1000;
  check("Day 4 wait, timing out", waited > 11 && waited < 18, `mechanical hand after ${waited.toFixed(1)}s`);
  const slept = ((h.cue("smack")?.at ?? 0) - (h.cue("windup")?.at ?? 0)) / 1000;
  check("Day 5 sleep", slept >= 2.9, `${slept.toFixed(1)}s between wind-up and smack`);
  const rounds = () => h.notes.filter((n) => n.cue?.kind === "applause");
  const count = () => rounds().reduce((s, n) => s + (n.cue?.kind === "applause" ? n.cue.claps : 0), 0);
  // Batches hold five, so the sixth envelope goes out with the next one, up to two seconds later.
  for (let i = 0; i < 100 && count() < 12; i++) await sleep(50);
  const [claps, total] = [rounds(), count()];
  check("Day 11 batching", total === 12 && claps.length < 6, `6 events, 12 claps, ${claps.length} round(s)`);
  h.done();
}

async function fist() {
  const h = await new Hand().listen();
  await h.raise({ pose: "fist" });
  const refused = await h.until("refused");
  await sleep(4000);
  check(
    "Day 2 fail fast",
    h.lines("as claimed").length === 0 && h.notes.filter((n) => n.cue?.kind === "refused").length === 1,
    `“${refused.line}”`,
  );
  h.done();
}

async function fixingHair() {
  const h = await new Hand().listen();
  await h.raise();
  await h.until("searching");
  await sleep(300);
  await h.offerTo(h, "mechanical");
  await h.until("windup");
  await h.lower();
  await sleep(7000);
  check("Day 5 cancel", !h.cue("smack"), "hand lowered during wind-up, no smack followed");
  h.done();
}

async function strangers() {
  const [a, b] = await Promise.all([new Hand().listen(), new Hand().listen()]);
  await a.raise();
  await sleep(400);
  await b.raise();
  await Promise.all([a.until("searching"), b.until("searching")]);
  await sleep(300);
  await b.offerTo(a);
  const [sa, sb] = await Promise.all([a.until("smack"), b.until("smack")]);
  await sleep(8000);
  const role = (h: Hand) => (h.cue("matched")?.cue as { role?: string } | undefined)?.role;
  check(
    "Day 4 wait, answered",
    role(a) === "lead" && role(b) === "partner" && Math.abs(sa.at - sb.at) < 250,
    `both told to smack ${Math.abs(sa.at - sb.at)}ms apart`,
  );
  check(
    "Partner's own search is called off",
    b.notes.filter((n) => n.cue?.kind === "smack").length === 1,
    `partner smacked ${b.notes.filter((n) => n.cue?.kind === "smack").length}x`,
  );
  a.done();
  b.done();
}

/** Five people with nobody to meet, a second apart. The free plan runs five steps at once, so slots must be given back. */
async function crowd() {
  const took = await Promise.all(
    Array.from({ length: 5 }, async (_, i) => {
      await sleep(i * 1000);
      const h = await new Hand().listen();
      await h.raise();
      const at = await h.until("smack", 50_000).then((n) => n.at, () => Infinity);
      h.done();
      return (at - h.raisedAt) / 1000;
    }),
  );
  check("Five at once", took.every((s) => s < 35), `hand up to smack: ${took.map((s) => `${s.toFixed(0)}s`).join(" ")}`);
}

/** Forty newcomers queue in one corridor, then somebody who has been left hanging before. */
async function queueing() {
  const corridor: Corridor = "east";
  const token = await (await fetch(`${APP}/api/token?corridor=${corridor}`)).json();
  const order: { fiveId: string; at: number }[] = [];
  const sub = await subscribe(
    { channel: `corridor:${corridor}`, topics: ["call"], key: token.key, apiBaseUrl: token.apiBaseUrl },
    (m) => void order.push({ fiveId: (m.data as { fiveId: string }).fiveId, at: Date.now() }),
  );
  const knock = (fiveId: string, seniority: number) => ({
    name: "corridor/knock.requested",
    data: { fiveId, handId: uuid(), corridor, round: 1, raisedAt: Date.now(), sentAt: Date.now(), seniority },
  });
  const newcomers: string[] = Array.from({ length: 40 }, () => uuid());
  const veteran: string = uuid();
  await inngest.send(newcomers.map((id) => knock(id, 0)));
  await inngest.send(knock(veteran, 600));
  const mine = () => order.filter((o) => o.fiveId === veteran || newcomers.includes(o.fiveId));
  for (let i = 0; i < 500 && mine().length < 41; i++) await sleep(50);
  const place = mine().findIndex((o) => o.fiveId === veteran) + 1;
  check("Day 10 priority", place > 0 && place < 41, `sent last of 41, served ${place}`);
  (sub as unknown as { close?: () => void }).close?.();
}

/** Needs SMACKS_PER_10S=4 in .env.local, so that six at once is too many. Six hands settle for the mechanical one at the same moment. */
async function rushHour() {
  const hands = await Promise.all(Array.from({ length: 6 }, () => new Hand().listen()));
  await Promise.all(hands.map((h) => h.raise()));
  await Promise.all(
    hands.map(async (h) => {
      await h.until("searching");
      await sleep(300);
      await h.offerTo(h, "mechanical");
      await h.until("smack", 55_000);
    }),
  );
  const at = hands.map((h) => h.cue("smack")?.at ?? 0).sort((x, y) => x - y);
  check(
    "Day 7 throttle",
    at[5] - at[0] > 3000,
    `6 at once, smacked at ${at.map((t) => `+${((t - at[0]) / 1000).toFixed(1)}s`).join(" ")}`,
  );
  const zones = hands.map((h) => (h.cue("instruct")?.cue as { zone?: string })?.zone);
  check("Day 12 experiment", zones.every(Boolean), `groups: ${zones.join(", ")}`);
  for (const h of hands) h.done();
}

const all = { alone, fist, fixingHair, strangers, crowd, ...(LOCAL && { queueing, rushHour }) };
const only = process.argv.slice(2);
const chosen = Object.entries(all).filter(([name]) => !only.length || only.includes(name));
const started = Date.now();
await Promise.all(chosen.map(([name, run]) => run().catch((e) => check(name, false, String(e.message ?? e)))));
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed in ${((Date.now() - started) / 1000).toFixed(0)}s`);
process.exit(failed ? 1 : 0);
