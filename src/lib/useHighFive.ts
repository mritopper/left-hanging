"use client";

import { useRealtime } from "inngest/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { corridorChannel, handChannel } from "@/inngest/channels";
import { NO_HAND, type Frame } from "./camera";
import { FIST, MECHANICAL_HAND, OPEN_HAND } from "./hand";
import { applause, smack } from "./sound";
import { CORRIDOR_NAMES, CORRIDORS, type Action, type Call, type Corridor, type Note, type Zone } from "./types";

export type Phase =
  | "idle"
  | "answering" // offered our palm to somebody already hanging
  | "filing"
  | "processing"
  | "searching"
  | "matched"
  | "windup"
  | "swing" // the smack is on its way and can't be called off
  | "smack"
  | "done"
  | "refused"
  | "lowered"
  | "lost";

const RESTING: Phase[] = ["idle", "done", "refused", "lowered", "lost"];
const WAITING: Phase[] = ["filing", "processing", "searching"];
export const isResting = (p: Phase) => RESTING.includes(p);

type Session = {
  phase: Phase;
  caption: { dept: string; line: string } | null;
  /** What the current high five has said so far. */
  trail: Note[];
  zone: Zone | null;
  partner: { kind: "human" | "mechanical"; points: number[] } | null;
  role: "lead" | "partner";
  hit: boolean | null;
  claps: number;
  seconds: number | null;
  raisedAt: number;
};
const FRESH: Session = {
  phase: "idle",
  caption: null,
  trail: [],
  zone: null,
  partner: null,
  role: "lead",
  hit: null,
  claps: 0,
  seconds: null,
  raisedAt: 0,
};

const CALL_LASTS_MS = 7000;
const ANSWER_PATIENCE_MS = 2500;
const SILENCE_MS = 25_000;

async function post(action: Action) {
  const res = await fetch("/api/hand", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(action),
    keepalive: true,
  });
  if (!res.ok) throw new Error(res.status === 429 ? "Too many hands from here. Rest your arm for a minute." : "");
}

const token = (query: string) => async () => {
  const res = await fetch(`/api/token?${query}`);
  if (!res.ok) throw new Error("No line to the building");
  return res.json();
};

/** Turns hand movements into requests, and what the workflow says back into a scene. */
export function useHighFive({ lowerAfterMs, ready }: { lowerAfterMs: number; ready: boolean }) {
  const [ids] = useState(() => ({
    handId: crypto.randomUUID() as string,
    corridor: CORRIDORS[Math.floor(Math.random() * CORRIDORS.length)] as Corridor,
  }));
  const [session, setSession] = useState<Session>(FRESH);
  /** Latest evidence for each primitive, kept from one high five to the next. */
  const [proofs, setProofs] = useState<Record<number, Note>>({});
  const [call, setCall] = useState<(Call & { heardAt: number }) | null>(null);

  // Everything below changes many times a second or inside callbacks, so it lives in one ref.
  const live = useRef({
    phase: "idle" as Phase,
    fiveId: "",
    raisedAt: 0,
    zone: null as Zone | null,
    hit: false,
    role: "lead" as "lead" | "partner",
    frame: NO_HAND as Frame,
    upSince: 0,
    downSince: 1,
    armed: true,
    wobbles: 0,
    lastWobble: { at: 0, x: 0, y: 0 },
    timesLeftHanging: 0,
    call: null as (Call & { heardAt: number }) | null,
    offered: new Set<string>(),
    seen: new Set<string>(),
    captions: [] as Note[],
    captionsHeld: false,
    lastHeard: 0,
    connected: false,
  }).current;
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>()).current;

  const later = useCallback(
    (ms: number, run: () => void) => {
      const t = setTimeout(() => {
        timers.delete(t);
        run();
      }, ms);
      timers.add(t);
    },
    [timers],
  );
  useEffect(() => () => timers.forEach(clearTimeout), [timers]);

  const go = useCallback(
    (phase: Phase, more: Partial<Session> = {}) => {
      live.phase = phase;
      setSession((s) => ({ ...s, ...more, phase }));
    },
    [live],
  );
  const lose = useCallback(
    (line: string) => {
      live.captions = [];
      go("lost", { caption: { dept: "Switchboard", line: line || "Nobody in the building is answering. Try again." } });
    },
    [go, live],
  );
  const send = useCallback((a: Action) => post(a).catch((e: Error) => lose(e.message)), [lose]);

  const wobble = useCallback(() => {
    live.wobbles += 1;
    live.lastWobble = { at: Date.now(), x: live.frame.x, y: live.frame.y };
    const pose = live.frame.pose ?? "palm";
    void send({
      action: "wobble",
      fiveId: live.fiveId,
      handId: ids.handId,
      pose,
      points: live.frame.points ?? (pose === "fist" ? FIST : OPEN_HAND),
      wobbles: live.wobbles,
      raisedAt: live.raisedAt,
      timesLeftHanging: live.timesLeftHanging,
    });
  }, [ids.handId, live, send]);

  const offer = useCallback(
    (to: string, by: "human" | "mechanical", mine: string | null) =>
      send({
        action: "offer",
        fiveId: to,
        byHandId: ids.handId,
        byFiveId: mine,
        by,
        points: by === "mechanical" ? MECHANICAL_HAND : (live.frame.points ?? OPEN_HAND),
      }),
    [ids.handId, live, send],
  );

  const file = useCallback(() => {
    go("filing", { caption: { dept: "Front Desk", line: "Hold still, please." } });
    live.wobbles = 0;
    wobble();
  }, [go, live, wobble]);

  const raise = useCallback(() => {
    const now = Date.now();
    Object.assign(live, {
      fiveId: crypto.randomUUID(),
      raisedAt: now,
      lastHeard: now,
      zone: null,
      hit: false,
      role: "lead",
      armed: false,
      captions: [],
      captionsHeld: false,
    });
    setSession({ ...FRESH, raisedAt: now });
    const waiting = live.call;
    if (waiting && now - waiting.heardAt < CALL_LASTS_MS && live.frame.pose === "palm") {
      const mine = live.fiveId;
      go("answering", { caption: { dept: "Search Party", line: "Somebody is hanging. Taking them your hand." } });
      void offer(waiting.fiveId, "human", null);
      // They may have found another hand in the meantime. Then it's our turn to hang.
      later(ANSWER_PATIENCE_MS, () => {
        if (live.phase === "answering" && live.fiveId === mine) file();
      });
    } else {
      file();
    }
  }, [file, go, later, live, offer]);

  const lower = useCallback(() => {
    void send({ action: "lower", fiveId: live.fiveId, handId: ids.handId });
    if (live.phase === "searching") live.timesLeftHanging += 1;
    live.captions = [];
    go("lowered", {
      caption: { dept: "Reception", line: "You were fixing your hair. Everything has been cancelled." },
      zone: null,
      partner: null,
    });
  }, [go, ids.handId, live, send]);

  /** Called for every camera frame, or whenever the held-down hand moves. */
  const onFrame = useCallback(
    (frame: Frame) => {
      live.frame = frame;
      const now = Date.now();
      if (frame.pose) {
        live.upSince ||= now;
        live.downSince = 0;
      } else if (!frame.points) {
        live.downSince ||= now;
        live.upSince = 0;
      }
      const down = live.downSince ? now - live.downSince : 0;
      const up = live.upSince ? now - live.upSince : 0;
      if (down > 400) live.armed = true;

      if (isResting(live.phase)) {
        // Without a line to the building we would miss everything it says, so wait for one.
        if (live.connected && live.armed && frame.pose && up >= (frame.pose === "fist" ? lowerAfterMs / 2 : lowerAfterMs / 5)) raise();
      } else if (live.phase === "answering") {
        if (down > lowerAfterMs) go("idle", FRESH);
      } else if (live.role === "lead" && [...WAITING, "matched", "windup"].includes(live.phase)) {
        if (down > lowerAfterMs) lower();
        else if (live.phase === "filing" && frame.pose) {
          const w = live.lastWobble;
          if (now - w.at > 300 && Math.hypot(frame.x - w.x, frame.y - w.y) > 0.04) wobble();
        }
      }
    },
    [go, live, lower, lowerAfterMs, raise, wobble],
  );
  // A hand that stops moving sends no frames in press-and-hold mode, so look again now and then.
  useEffect(() => {
    const t = setInterval(() => {
      onFrame(live.frame);
      const now = Date.now();
      if (WAITING.includes(live.phase) && now - live.lastHeard > SILENCE_MS) lose("");
      if (live.call && now - live.call.heardAt > CALL_LASTS_MS) {
        live.call = null;
        setCall(null);
      }
    }, 100);
    return () => clearInterval(t);
  }, [live, lose, onFrame]);

  const land = useCallback(() => {
    const { pose, y } = live.frame;
    live.hit = pose === "palm" && y < 0.5 === (live.zone === "up_high");
    if (live.hit) smack();
    live.captionsHeld = false;
    go("smack", { hit: live.hit });
    const mine = live.fiveId;
    later(2600, () => {
      if (live.phase === "smack" && live.fiveId === mine) go("done");
    });
  }, [go, later, live]);

  const hear = useCallback(
    (note: Note) => {
      if (live.seen.has(note.id)) return;
      live.seen.add(note.id);
      const cue = note.cue;
      if (cue?.kind === "matched" && cue.role === "partner") {
        // Somebody took the hand we offered. Drop our own search and join theirs.
        if (!live.frame.pose || !(live.phase === "answering" || WAITING.includes(live.phase))) return;
        live.fiveId = note.fiveId;
        live.role = "partner";
      } else if (note.fiveId !== live.fiveId || live.phase === "lowered") {
        return;
      }
      live.lastHeard = Date.now();
      // Big news jumps the queue of captions.
      if (cue?.kind === "matched" || cue?.kind === "smack") live.captions = [];
      live.captions.push(note);
      if (note.days.length) setProofs((p) => ({ ...p, ...Object.fromEntries(note.days.map((d) => [d, note])) }));
      setSession((s) => ({ ...s, trail: [...s.trail, note] }));

      switch (cue?.kind) {
        case "filed":
          return go("processing");
        case "searching":
          return go("searching");
        case "refused":
          return go("refused");
        case "matched":
          if (cue.partner === "mechanical") live.timesLeftHanging += 1;
          else live.timesLeftHanging = 0;
          return go("matched", { partner: { kind: cue.partner, points: cue.points }, role: cue.role });
        case "instruct":
          live.zone = cue.zone;
          return go(live.phase, { zone: cue.zone });
        case "windup":
          return go("windup");
        case "smack":
          go("swing");
          later(cue.inMs, land);
          live.captionsHeld = true;
          return;
        case "applause":
          applause(cue.claps);
          return setSession((s) => ({ ...s, claps: s.claps + cue.claps }));
        case "receipt":
          return setSession((s) => ({ ...s, seconds: cue.seconds }));
        case "ask": {
          const { fiveId } = note;
          return later(900, () => void post({ action: "contact", fiveId, hit: live.hit }).catch(() => {}));
        }
      }
    },
    [go, land, later, live],
  );

  const hearCall = useCallback(
    (c: Call) => {
      if (live.offered.has(c.id) || c.fiveId === live.fiveId) return;
      const heard = { ...c, heardAt: Date.now() };
      const older = c.raisedAt < live.raisedAt || (c.raisedAt === live.raisedAt && c.fiveId < live.fiveId);
      if (WAITING.includes(live.phase) && live.frame.pose === "palm") {
        // Two people hanging at once: the newer one goes to the older one, never both ways.
        if (!older) return;
        live.offered.add(c.id);
        void offer(c.fiveId, "human", live.fiveId);
      } else if (isResting(live.phase)) {
        live.offered.add(c.id);
        live.call = heard;
        setCall(heard);
      }
    },
    [live, offer],
  );

  // One caption at a time, long enough to read.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      const note = live.captionsHeld ? undefined : live.captions.shift();
      if (note) setSession((s) => ({ ...s, caption: { dept: note.dept, line: note.line } }));
      t = setTimeout(next, note ? (live.captions.length > 2 ? 650 : 1100) : 60);
    };
    next();
    return () => clearTimeout(t);
  }, [live]);

  const hand = useMemo(() => handChannel(ids.handId), [ids]);
  const corridor = useMemo(() => corridorChannel(ids.corridor), [ids]);
  const own = useRealtime({
    channel: hand,
    topics: ["note"] as const,
    token: useMemo(() => token(`hand=${ids.handId}`), [ids]),
    // The free plan has 50 live connections, so only people with a hand to raise get a second one.
    enabled: ready,
    autoCloseOnTerminal: false,
    historyLimit: 100,
  });
  const others = useRealtime({
    channel: corridor,
    topics: ["call"] as const,
    token: useMemo(() => token(`corridor=${ids.corridor}`), [ids]),
    pauseOnHidden: true,
    autoCloseOnTerminal: false,
    historyLimit: 50,
  });
  const connected = own.connectionStatus === "open";
  useEffect(() => void (live.connected = connected), [connected, live]);
  useEffect(() => own.messages.all.forEach((m) => hear(m.data as Note)), [own.messages.all, hear]);
  useEffect(() => others.messages.all.forEach((m) => hearCall(m.data as Call)), [others.messages.all, hearCall]);

  const settle = useCallback(() => void offer(live.fiveId, "mechanical", null), [live, offer]);
  const clap = useCallback(() => {
    void send({ action: "clap", fiveId: live.fiveId, handId: ids.handId, claps: 1 });
  }, [ids.handId, live, send]);

  return {
    ...session,
    proofs,
    call: call && { ...call, place: CORRIDOR_NAMES[call.corridor] },
    place: CORRIDOR_NAMES[ids.corridor],
    connected,
    onFrame,
    settle,
    clap,
  };
}
