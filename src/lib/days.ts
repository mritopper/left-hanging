export type Day = { day: number; name: string; short: string; job: string; code: string; hint?: string };

export const REPO = process.env.NEXT_PUBLIC_REPO_URL ?? "";

export const DAYS: Day[] = [
  {
    day: 1,
    name: "Durable steps",
    short: "Steps",
    job: "Your hand is measured once and given a random number. The run then stops and starts many times, and the number never changes.",
    code: 'step.run("measure", …)\nstep.run("print-glove-again", …)',
  },
  {
    day: 2,
    name: "Fail fast",
    short: "Fail fast",
    job: "A fist will still be a fist on the fourth try, so it is refused on the first.",
    code: 'throw new NonRetriableError(\n  "That is a fist.")',
    hint: "Show a fist to see this one.",
  },
  {
    day: 3,
    name: "Invoke",
    short: "Invoke",
    job: "The Department of Aim misses a lot. It is its own function with its own run, so its problems stay its own.",
    code: 'step.invoke("aim", {\n  function: departmentOfAim })',
  },
  {
    day: 4,
    name: "Wait for event",
    short: "Wait",
    job: "The workflow stops until another person raises a palm. After twelve seconds it sends the mechanical hand.",
    code: 'step.waitForEvent("wait-for-palm", {\n  match: "data.fiveId", timeout: "6s" })',
  },
  {
    day: 5,
    name: "Sleep and cancel",
    short: "Sleep",
    job: "Three seconds of wind-up. Lower your hand before it ends and the whole run is cancelled.",
    code: 'step.sleep("wind-up", "3s")\ncancelOn: [{ event: handLowered }]',
  },
  {
    day: 6,
    name: "Concurrency keys",
    short: "Lanes",
    job: "Each corridor takes one knock at a time. A queue in the Cafeteria never holds up the East Corridor.",
    code: 'concurrency: [{ limit: 5 },\n  { key: "event.data.corridor", limit: 1 }]',
  },
  {
    day: 7,
    name: "Throttling",
    short: "Throttle",
    job: "Health & Safety allows twelve smacks per ten seconds across the whole building.",
    code: 'throttle: { limit: 12, period: "10s" }',
  },
  {
    day: 8,
    name: "Debounce",
    short: "Debounce",
    job: "Nobody holds a hand still. Every wobble is an event, and one quiet second later it is one hand on file.",
    code: 'debounce: { key: "event.data.fiveId",\n  period: "1s", timeout: "5s" }',
  },
  {
    day: 9,
    name: "Fan-out",
    short: "Fan-out",
    job: "One event per corridor, one run per event, so the whole building hears about you at once.",
    code: 'step.sendEvent("fan-out",\n  corridors.map(knock))',
  },
  {
    day: 10,
    name: "Priority",
    short: "Priority",
    job: "Every time you are left hanging, you move two minutes up the queue for next time.",
    code: 'priority: {\n  run: "event.data.seniority" }',
    hint: "Get left hanging once, then go again to see this one.",
  },
  {
    day: 11,
    name: "Batching",
    short: "Batch",
    job: "Each clap arrives in its own envelope. Accounts adds them up and delivers one round of applause.",
    code: 'batchEvents: { maxSize: 5,\n  timeout: "2s", key: "event.data.fiveId" }',
  },
  {
    day: 12,
    name: "Agent Evals",
    short: "Evals",
    job: "Half of all hands are told “up high”, half “down low”. Each is scored on whether contact was made.",
    code: 'group.experiment("instruction", …)\ncreateScorer(…, "contact-made")',
  },
];
