"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadHandFinder, NO_HAND, watchCamera, type Frame } from "@/lib/camera";
import { DAYS, REPO } from "@/lib/days";
import { FIST, OPEN_HAND } from "@/lib/hand";
import { setMuted, wakeSound } from "@/lib/sound";
import type { Note } from "@/lib/types";
import { isResting, useHighFive } from "@/lib/useHighFive";
import { Glove } from "./Glove";

type Mode = "choose" | "starting" | "camera" | "hold";

const clamp = (n: number) => Math.max(0.08, Math.min(0.92, n));

export function Stage() {
  const [mode, setMode] = useState<Mode>("choose");
  const [trouble, setTrouble] = useState("");
  const [frame, setFrame] = useState<Frame>(NO_HAND);
  const [fist, setFist] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [now, setNow] = useState(0);
  const stage = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stopCamera = useRef<() => void>(undefined);
  const held = useRef(false);

  // A camera loses sight of a hand now and then, so it gets longer before that counts as lowering.
  const five = useHighFive({
    lowerAfterMs: mode === "camera" ? 1500 : 150,
    ready: mode === "camera" || mode === "hold",
  });
  const { phase, zone, partner, caption, onFrame } = five;
  const resting = isResting(phase);
  const hanging = !resting && !["smack", "swing"].includes(phase);

  const show = useCallback(
    (f: Frame) => {
      setFrame(f);
      onFrame(f);
    },
    [onFrame],
  );
  // The loop outlives any one render, so it always calls the latest version.
  const latest = useRef(show);
  useEffect(() => void (latest.current = show), [show]);

  useEffect(() => () => stopCamera.current?.(), []);
  // Have the hand finder ready before anybody asks for it, unless they are saving data.
  useEffect(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const t = setTimeout(() => loadHandFinder().catch(() => {}), 1200);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!hanging) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [hanging]);

  async function startCamera() {
    wakeSound();
    setTrouble("");
    setMode("starting");
    try {
      stopCamera.current = await watchCamera(video.current!, (f) => latest.current(f));
      setMode("camera");
    } catch (e) {
      const name = (e as Error).name;
      setTrouble(
        name === "NotAllowedError"
          ? "The camera is blocked. Allow it in your browser, or press and hold instead."
          : name === "NotFoundError"
            ? "No camera found. Press and hold instead."
            : "The hand finder didn’t load. Press and hold instead.",
      );
      setMode("choose");
    }
  }

  const holdAt = useCallback(
    (x: number, y: number, asFist = fist) => {
      held.current = true;
      const points = asFist ? FIST : OPEN_HAND;
      show({ pose: asFist ? "fist" : "palm", points, x: clamp(x), y: clamp(y) });
    },
    [fist, show],
  );
  const letGo = useCallback(() => {
    if (!held.current) return;
    held.current = false;
    show(NO_HAND);
  }, [show]);

  const fromPointer = (e: React.PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    holdAt((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  };

  // Space holds the hand up, arrows move it.
  const keyY = useRef(0.5);
  useEffect(() => {
    if (mode !== "hold") return;
    const down = (e: KeyboardEvent) => {
      const onControl = (e.target as HTMLElement).closest?.("a, button:not(.grab), summary");
      if (e.code === "Space" && !onControl) {
        e.preventDefault();
        if (!e.repeat) {
          wakeSound();
          keyY.current = 0.5;
          holdAt(0.5, 0.49);
        }
      } else if (held.current && (e.code === "ArrowUp" || e.code === "ArrowDown")) {
        e.preventDefault();
        keyY.current = clamp(keyY.current + (e.code === "ArrowUp" ? -0.12 : 0.12));
        holdAt(0.5, keyY.current);
      }
    };
    const up = (e: KeyboardEvent) => e.code === "Space" && letGo();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", letGo);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", letGo);
    };
  }, [holdAt, letGo, mode]);

  const runs = new Set(five.trail.map((n) => n.runId)).size;
  const clock = hanging && now > five.raisedAt ? ((now - five.raisedAt) / 1000).toFixed(1) : "0.0";
  const handUp = frame.points !== null;
  const ready = mode === "camera" || mode === "hold";
  const landed = phase === "smack" || phase === "done";

  let title: string;
  let line: string;
  if (landed && five.hit !== null) {
    title = five.hit ? "High five." : zone === "down_low" ? "Too slow." : "Swing and a miss.";
    line =
      phase === "done" && five.seconds !== null
        ? `It took ${five.seconds.toFixed(1)} seconds and at least ${runs} workflow runs. ${mode === "camera" ? "Lower your hand, then raise it" : "Let go, then hold"} to go again.`
        : (caption?.line ?? "");
  } else if (caption) {
    title = zone && !resting ? (zone === "up_high" ? "Up high!" : "Down low!") : caption.dept;
    line = caption.line;
  } else if (mode === "starting") {
    title = "One moment";
    line = "Waking the hand finder. The first time takes a few seconds.";
  } else if (five.call && !ready) {
    title = "Somebody is hanging";
    line = `Their hand is up in ${five.call.place} right now. Yours would do.`;
  } else if (ready && handUp && !five.connected) {
    title = "All lines are busy";
    line = "Keep your hand up. We start the moment one frees up.";
  } else if (mode === "camera") {
    title = "Raise your hand";
    line = "Open palm, facing the camera. Keep it up until you are told to move it.";
  } else if (mode === "hold") {
    title = "Press and hold";
    line = "Hold the blue and slide up or down when told. Or hold the space bar and use the arrow keys.";
  } else {
    title = "Raise your hand for a high five";
    line = "With a stranger, arranged by twelve departments.";
  }

  return (
    <section
      ref={stage}
      className="stage"
      data-phase={phase}
      data-zone={zone ?? undefined}
      data-hit={landed ? String(five.hit) : undefined}
      data-mode={mode}
      onPointerDown={(e) => {
        if (mode !== "hold" || e.button !== 0 || (e.target as HTMLElement).closest("button, a")) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        fromPointer(e);
      }}
      onPointerMove={(e) => held.current && e.currentTarget.hasPointerCapture(e.pointerId) && fromPointer(e)}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onContextMenu={(e) => mode === "hold" && e.preventDefault()}
    >
      <header className="bar">
        <p className="mark">Left Hanging</p>
        <nav>
          <button
            type="button"
            className="quiet"
            aria-pressed={quiet}
            onClick={() => {
              setQuiet(!quiet);
              setMuted(!quiet);
            }}
          >
            {quiet ? "Sound off" : "Sound on"}
          </button>
          <a href="#how">How it works</a>
          {REPO && <a href={REPO}>Code</a>}
        </nav>
      </header>

      <div className="caption" aria-live="polite">
        <h1>{title}</h1>
        <p>{line}</p>
        {mode === "choose" && (
          <ol className="rules" aria-label="How to play">
            <li>Raise your hand.</li>
            <li>Wait for a stranger to raise theirs.</li>
            <li>Move up high or down low when told. SMACK!</li>
          </ol>
        )}
        {mode === "choose" && (
          <div className="choices">
            <button type="button" className="primary" onClick={startCamera}>
              Use my camera
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                wakeSound();
                setTrouble("");
                setMode("hold");
              }}
            >
              No camera? Press and hold
            </button>
            <small>{trouble || "Video never leaves this device. Only the outline of your hand does."}</small>
          </div>
        )}
      </div>

      <div className="arena" aria-hidden="true">
        <div className="band band-up" />
        <div className="band band-down" />
        {phase === "smack" && five.hit && (
          <svg className="burst" viewBox="-100 -100 200 200">
            <polygon points={BURST} />
          </svg>
        )}
        <div className={`slot you${resting && !handUp ? " resting" : ""}`} style={{ "--y": handUp ? clamp(frame.y) : 1.04 } as React.CSSProperties}>
          <Glove points={frame.points ?? OPEN_HAND} kind="you" />
          {hanging && <output className="clock">{clock}s</output>}
        </div>
        {partner ? (
          <div
            className="slot them"
            style={{ "--y": phase === "smack" && five.hit ? clamp(frame.y) : phase === "done" || !zone ? 0.5 : zone === "down_low" ? 0.76 : 0.24 } as React.CSSProperties}
          >
            <Glove points={partner.points} kind={partner.kind} />
            <span className="tag">{partner.kind === "human" ? "A real person" : "Mechanical hand"}</span>
          </div>
        ) : (
          hanging && (
            <div className="slot vacant" style={{ "--y": 0.5 } as React.CSSProperties}>
              <Glove points={OPEN_HAND} kind="vacant" />
              <span className="tag">Nobody yet</span>
            </div>
          )
        )}
        {phase === "smack" && five.hit && <p className="word">SMACK</p>}
      </div>

      <div className="side">
        <video ref={video} className="self" muted playsInline hidden={mode !== "camera"} />
        {phase === "searching" && (
          <button type="button" className="secondary" onClick={five.settle}>
            Settle for the mechanical hand
          </button>
        )}
        {phase === "done" && (
          <button type="button" className="secondary" onClick={five.clap}>
            Clap{five.claps > 0 ? ` (${five.claps} so far)` : ""}
          </button>
        )}
        {mode === "hold" && resting && phase !== "done" && (
          <button type="button" className="secondary" aria-pressed={fist} onClick={() => setFist(!fist)}>
            {fist ? "Use an open palm" : "Make it a fist"}
          </button>
        )}
      </div>

      <ol className="stamps" aria-label="Inngest primitives used so far">
        {DAYS.map((d) => (
          <li key={d.day} data-lit={d.day in five.proofs}>
            <a href={`#day-${d.day}`} aria-label={`${d.name}${d.day in five.proofs ? ", used" : ""}`}>
              <b>{d.day}</b>
              <span>{d.short}</span>
            </a>
          </li>
        ))}
      </ol>

      <Proofs notes={five.proofs} />
    </section>
  );
}

const BURST = Array.from({ length: 28 }, (_, i) => {
  const r = i % 2 ? 58 : i % 4 ? 82 : 98;
  const a = (i / 28) * Math.PI * 2;
  return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r * 0.86).toFixed(1)}`;
}).join(" ");

/** Writes what your own run did into the explanation further down the page. */
function Proofs({ notes }: { notes: Record<number, Note> }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return DAYS.map((d) => {
    const slot = document.getElementById(`proof-${d.day}`);
    const note = notes[d.day];
    if (!slot) return null;
    return createPortal(
      note ? (
        <>
          <strong>Your run:</strong> {note.line} <code title="Inngest run ID">{note.runId}</code>
        </>
      ) : (
        <span>{d.hint ?? "Waiting for your hand."}</span>
      ),
      slot,
      String(d.day),
    );
  });
}
