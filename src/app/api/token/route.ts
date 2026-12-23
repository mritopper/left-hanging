import { getClientSubscriptionToken } from "inngest/react";
import { z } from "zod";
import { corridorChannel, handChannel } from "@/inngest/channels";
import { inngest } from "@/inngest/client";
import { CORRIDORS } from "@/lib/types";

const query = z.union([z.object({ hand: z.uuid() }), z.object({ corridor: z.enum(CORRIDORS) })]);

/** Read-only pass to listen to your own hand, or to the corridor you are standing in. */
export async function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "Unknown channel" }, { status: 400 });
  const token =
    "hand" in parsed.data
      ? await getClientSubscriptionToken(inngest, { channel: handChannel(parsed.data.hand), topics: ["note", "hello"] })
      : await getClientSubscriptionToken(inngest, {
          channel: corridorChannel(parsed.data.corridor),
          topics: ["call", "hello"],
        });
  return Response.json(token, { headers: { "cache-control": "no-store" } });
}
