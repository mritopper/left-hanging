import { Inngest } from "inngest";
import { scoreMiddleware } from "inngest/experimental";

export const inngest = new Inngest({
  id: "left-hanging",
  middleware: [scoreMiddleware()],
  // Stay well inside the route's 60 second limit on Vercel.
  checkpointing: { maxRuntime: "40s" },
});
