import { eventType, invoke, staticSchema } from "inngest";
import type { Corridor, Pose } from "@/lib/types";

export type RaisedHand = {
  fiveId: string;
  handId: string;
  pose: Pose | "gone";
  points: number[];
  wobbles: number;
  raisedAt: number;
  seniority: number;
};

export const handWobbled = eventType("hand/wobbled", { schema: staticSchema<RaisedHand>() });
export const handRaised = eventType("hand/raised", { schema: staticSchema<RaisedHand>() });
export const handLowered = eventType("hand/lowered", {
  schema: staticSchema<{ fiveId: string; handId: string }>(),
});
/** This hand has been promised to somebody else's high five. Only the server sends it. */
export const handClaimed = eventType("hand/claimed", { schema: staticSchema<{ fiveId: string }>() });

export const corridorKnock = eventType("corridor/knock.requested", {
  schema: staticSchema<{
    fiveId: string;
    handId: string;
    corridor: Corridor;
    round: number;
    raisedAt: number;
    seniority: number;
    sentAt: number;
  }>(),
});

export const palmOffered = eventType("palm/offered", {
  schema: staticSchema<{
    fiveId: string;
    byHandId: string;
    byFiveId: string | null;
    by: "human" | "mechanical";
    points: number[];
  }>(),
});

export const contactReported = eventType("contact/reported", {
  schema: staticSchema<{ fiveId: string; hit: boolean }>(),
});

export const crowdClapped = eventType("crowd/clapped", {
  schema: staticSchema<{ fiveId: string; handIds: string[]; claps: number }>(),
});

export const aimRequested = invoke(staticSchema<{ fiveId: string; handId: string }>());
export const smackRequested = invoke(
  staticSchema<{ fiveId: string; handIds: string[]; seniority: number; askedAt: number }>(),
);
