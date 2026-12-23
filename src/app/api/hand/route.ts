import { corridorChannel, handChannel } from "@/inngest/channels";
import { inngest } from "@/inngest/client";
import { contactReported, crowdClapped, handLowered, handWobbled, palmOffered } from "@/inngest/events";
import { allow } from "@/lib/limit";
import { actionSchema, seniority, type Action } from "@/lib/types";

function toEvents(a: Exclude<Action, { action: "hello" }>) {
  switch (a.action) {
    case "wobble": {
      const { action: _, timesLeftHanging, ...hand } = a;
      return [handWobbled.create({ ...hand, seniority: seniority(timesLeftHanging) })];
    }
    case "lower":
      return [
        handLowered.create({ fiveId: a.fiveId, handId: a.handId }),
        // If the hand was still being filed, this replaces it: there is no hand.
        handWobbled.create({
          fiveId: a.fiveId,
          handId: a.handId,
          pose: "gone",
          points: [],
          wobbles: 0,
          raisedAt: 0,
          seniority: 0,
        }),
      ];
    case "offer": {
      const { action: _, ...offer } = a;
      return [palmOffered.create(offer)];
    }
    case "contact":
      return [contactReported.create({ fiveId: a.fiveId, hit: a.hit })];
    case "clap":
      return [crowdClapped.create({ fiveId: a.fiveId, handIds: [a.handId], claps: a.claps })];
  }
}

export async function POST(request: Request) {
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!allow(visitor)) return Response.json({ error: "One hand at a time, please" }, { status: 429 });

  const text = await request.text();
  if (text.length > 2000) return Response.json({ error: "Hand too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Not a hand" }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Not a hand" }, { status: 400 });

  if (parsed.data.action === "hello") {
    // Answered straight away, without a workflow, so it never waits behind somebody's high five.
    const { to } = parsed.data;
    const line = "hand" in to ? handChannel(to.hand).hello : corridorChannel(to.corridor).hello;
    await inngest.realtime.publish(line, { at: Date.now() });
    return Response.json({ ok: true });
  }
  await inngest.send(toEvents(parsed.data));
  return Response.json({ ok: true });
}
