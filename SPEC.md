# Left Hanging: one-page spec

**One line:** Raise your hand to your webcam and twelve departments try to find you somebody to high five, while you stand there.

**The simple thing:** one high five.

**The moment:** your arm is up, nothing is happening, and the caption says "Department of Aim: aimed at your forehead. Trying again." Then a stranger's glove swings in and both screens go SMACK.

**Demo path (build first):** raise palm → filed → measured → aimed → corridors searched → stranger or mechanical hand → instruction → wind-up → SMACK → applause.

**Must work alone.** After two rounds of searching, a clearly labelled mechanical hand steps in. Anyone without a webcam can press and hold instead.

**Must work in a crowd.** Two people with raised hands on different computers meet each other.

**Honesty rules:** every line on screen is published by a real Inngest run. The printer jam and the bad aim are an act, and the page says so. They don't throw, because a retry holds a concurrency slot for about 30 seconds. The mechanical hand is never presented as a person.

**Privacy:** video never leaves the device. Only 21 hand points and an open-palm/fist label are sent.

**Not building:** accounts, database, leaderboards, chat, video between strangers.

| Day | Primitive | Job here |
|---|---|---|
| 1 | Durable steps | Hand measured once, however often the run stops and starts |
| 2 | Fail fast | A fist is refused with no retries |
| 3 | Invoke | Department of Aim is its own function with its own run |
| 4 | Wait for event | Waits for another human's palm |
| 5 | Sleep and cancel | Wind-up pause; lowering your hand cancels the run |
| 6 | Concurrency keys | One knock at a time per corridor |
| 7 | Throttling | Twelve smacks per ten seconds, for safety |
| 8 | Debounce | A waving hand is filed once |
| 9 | Fan-out | One event and one run per corridor |
| 10 | Priority | People left hanging before get knocked for first |
| 11 | Batching | Claps arrive as one round of applause |
| 12 | Agent Evals | "Up high" vs "down low", scored by whether contact was made |
