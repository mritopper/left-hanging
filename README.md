# Left Hanging

**Raise your hand for a high five. Twelve departments will arrange it. Please keep your arm up until they get back to you.**

![Two gloves meet in the middle of the screen: SMACK. The other glove is labelled “A real person”.](docs/smack.jpg)

Hold your palm up to your webcam and an [Inngest](https://www.inngest.com) workflow goes looking for somebody to slap it. Your hand is filed, measured, fitted for a glove and aimed at (badly) while a clock counts how long you have been standing there. If somebody else on the site puts their hand up, both screens go **SMACK** at the same moment. If nobody does, you get the mechanical hand.

Made for the Inngest × CodeTV [12 Days of [weird] Workflows](https://www.inngest.com/12-days-of-workflows) build-a-thon.

## Try it

1. Choose **Use my camera** and raise an open palm. No camera? Choose **Press and hold**, then hold the mouse, a finger or the space bar.
2. Keep it up. About ten seconds with a partner, about twenty alone.
3. When you are told **up high** or **down low**, move your hand to the lit half. Too slow counts as a miss.
4. Then try to light all twelve stamps: show a **fist**, and go again after being left hanging.

Better with two: open it on two devices and raise both hands.

## The twelve

All of it is in [`src/inngest/functions.ts`](src/inngest/functions.ts).

| Day | Primitive | What it does here |
| --- | --- | --- |
| 1 | Durable steps | Your hand is measured once and given a random number. The run then stops and starts many times, and the number never changes. |
| 2 | Fail fast | A fist throws `NonRetriableError`. It will still be a fist on the fourth try. |
| 3 | Invoke | The Department of Aim is its own function with its own run, so its problems stay its own. |
| 4 | Wait for event | `step.waitForEvent` until somebody else offers a palm. Two rounds of six seconds, then the mechanical hand. |
| 5 | Sleep and cancel | A three second wind-up. Lower your hand and `cancelOn` ends the run: you were fixing your hair. |
| 6 | Concurrency keys | One knock at a time per corridor, so a queue in one never blocks another. |
| 7 | Throttling | Twelve smacks per ten seconds, building-wide. Health & Safety insists. |
| 8 | Debounce | Every wobble of your hand is an event. One quiet second later it is one hand on file. |
| 9 | Fan-out | One event and one run for each corridor. |
| 10 | Priority | Each time you are left hanging, you move up to two minutes ahead in the queue. |
| 11 | Batching | Claps arrive in envelopes and are delivered as one round of applause. |
| 12 | Agent Evals | An experiment tells half of all hands “up high” and half “down low”. A deferred scorer asks whether contact was made. |

## How two strangers meet

There is no database. Everybody on the page listens to one of three corridors over Inngest Realtime.

```
your hand ─► file-hand (debounce) ─► arrange-high-five
                                       ├─ invoke  department-of-aim
                                       ├─ fan out knock-on-corridor ×3 ──► everybody else on the page
                                       ├─ wait for palm/offered  ◄──────── somebody puts a hand up
                                       ├─ experiment, sleep
                                       ├─ invoke  perform-smack (throttle) ─► both screens
                                       └─ defer   score-contact
                                              crowd/clapped ─► round-of-applause (batch)
```

If two people are both hanging, the newer hand always goes to the older one. The older run then cancels the newer one with a `hand/claimed` event, so nobody is promised twice.

Now and then a live connection opens and delivers nothing. So the page says hello on each line first and redials if nobody answers ([`useLine.ts`](src/lib/useLine.ts)).

## What is real and what is scripted

- Every department's message is published by the run that did the work. The page shows the run IDs.
- The glove printer always jams once and Aim always misses twice. That is an act: they are ordinary steps that report a failure, not errors that Inngest retries. They used to throw for real, until we found that a failed step keeps its concurrency slot for about 30 seconds while it retries. With five slots on the free plan, two raised hands froze the whole building.
- Five members of staff always clap.
- The mechanical hand is labelled as one. “A real person” is only shown when another browser offered its palm.

## Privacy

Hand tracking (MediaPipe) runs in your browser and video never leaves it. What is sent is 21 points outlining your hand, and whether it is a palm or a fist. Nothing is stored beyond Inngest's own run history.

## Run it locally

Needs Node 22 or newer. No accounts or keys.

```sh
npm install
cp .env.example .env.local
npm run dev       # http://localhost:3055
npm run engine    # the Inngest Dev Server, http://localhost:8288 (second terminal)
```

```sh
npm test                  # hand poses, API validation, limits
npm run test:primitives   # raises real hands and checks what each primitive did (needs both servers)
```

## Deploy

1. Import the repo in Vercel. No settings to change.
2. Install the [Inngest integration](https://www.inngest.com/docs/deploy/vercel) for the project. It sets both keys.
3. Register the functions, now and after every push: `curl -X PUT https://your-app.vercel.app/api/inngest`. Going through the public address means Deployment Protection can stay on.
4. Optionally set `NEXT_PUBLIC_REPO_URL`, then redeploy.
5. Check it: `APP_URL=https://your-app.vercel.app npm run test:primitives`

It is sized for Inngest's free plan: batches of five, no concurrency limit above five, and one live connection per visitor until they put a hand up.

## Built with

Next.js, Inngest, MediaPipe Hand Landmarker, and Claude Code, which wrote most of the code. MIT licence.
