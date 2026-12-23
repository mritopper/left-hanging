import { useRealtime } from "inngest/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { corridorChannel, handChannel } from "@/inngest/channels";
import type { Action } from "./types";

type Hello = Extract<Action, { action: "hello" }>["to"];
type Options = {
  channel: ReturnType<typeof handChannel> | ReturnType<typeof corridorChannel>;
  topic: "note" | "call";
  to: Hello;
  enabled?: boolean;
  /** Something depends on this line right now, so notice sooner if it goes quiet. */
  busy?: boolean;
};

const ANSWER_WITHIN_MS = 2500;
const QUIET_MS = { busy: 7000, resting: 20_000 };

/**
 * A live connection that checks itself. A connection can open, report no error and still deliver
 * nothing, which looks exactly like being left hanging. So say hello, and redial if nobody answers.
 */
export function useLine({ channel, topic, to, enabled = true, busy = false }: Options) {
  const [dial, setDial] = useState(0);
  const [alive, setAlive] = useState(false);
  const live = useRef({ heard: 0, busy }).current;
  live.busy = busy;

  const target = JSON.stringify(to);
  const token = useMemo(
    () => async () => {
      const res = await fetch(`/api/token?${new URLSearchParams(JSON.parse(target))}`);
      if (!res.ok) throw new Error("No line to the building");
      return res.json();
    },
    [target],
  );
  const { connectionStatus, messages } = useRealtime({
    channel: channel as ReturnType<typeof handChannel>,
    topics: [topic, "hello"] as unknown as readonly ["note", "hello"],
    key: `${target}:${dial}`,
    token,
    enabled,
    autoCloseOnTerminal: false,
    historyLimit: 100,
  });
  const open = connectionStatus === "open";
  const all = messages.all;

  useEffect(() => {
    if (all.length) live.heard = Date.now();
  }, [all, live]);

  useEffect(() => {
    if (!open) return setAlive(false);
    let asked = 0;
    let deadline = 0;
    const ask = async () => {
      const mine = (asked = Date.now());
      deadline = mine + 8000;
      const body = JSON.stringify({ action: "hello", to: JSON.parse(target) });
      const res = await fetch("/api/hand", { method: "POST", body }).catch(() => null);
      if (res?.ok && asked === mine) deadline = Date.now() + ANSWER_WITHIN_MS;
    };
    void ask();
    const t = setInterval(() => {
      const now = Date.now();
      if (live.heard >= asked) {
        setAlive(true);
        if (now - live.heard > (live.busy ? QUIET_MS.busy : QUIET_MS.resting)) void ask();
      } else if (now > deadline) {
        setAlive(false);
        setDial((d) => d + 1);
      }
    }, 100);
    return () => clearInterval(t);
  }, [open, dial, live, target]);

  const heard = useMemo(() => all.filter((m) => (m.topic as string) === topic).map((m) => m.data as unknown), [all, topic]);
  return { heard, alive: open && alive };
}
