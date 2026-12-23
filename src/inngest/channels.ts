import { channel } from "inngest/realtime";
import { callSchema, helloSchema, noteSchema, type Corridor } from "@/lib/types";

/** Private line to one raised hand. The id is a random UUID that is never shown to anybody else. */
export const handChannel = channel({
  name: (handId: string) => `hand:${handId}`,
  topics: { note: { schema: noteSchema }, hello: { schema: helloSchema } },
});

/** Everybody standing in one corridor. */
export const corridorChannel = channel({
  name: (corridor: Corridor) => `corridor:${corridor}`,
  topics: { call: { schema: callSchema }, hello: { schema: helloSchema } },
});
