let ctx: AudioContext | null = null;
let muted = false;

/** Call from a click or key press; browsers refuse sound before that. */
export function wakeSound() {
  ctx ??= new AudioContext();
  void ctx.resume();
}
export const setMuted = (m: boolean) => void (muted = m);

function clap(at: number, volume: number, tone: number) {
  if (!ctx) return;
  const length = 0.09;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 6;
  const noise = new AudioBufferSourceNode(ctx, { buffer });
  const filter = new BiquadFilterNode(ctx, { type: "bandpass", frequency: tone, Q: 0.7 });
  const gain = new GainNode(ctx, { gain: volume });
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start(at);
}

export function smack() {
  if (!ctx || muted) return;
  const now = ctx.currentTime;
  clap(now, 2.4, 1500);
  clap(now + 0.006, 1.6, 2600);
  const thump = new OscillatorNode(ctx, { frequency: 170 });
  const gain = new GainNode(ctx, { gain: 0.7 });
  thump.frequency.exponentialRampToValueAtTime(50, now + 0.12);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
  thump.connect(gain).connect(ctx.destination);
  thump.start(now);
  thump.stop(now + 0.18);
}

export function applause(claps: number) {
  if (!ctx || muted) return;
  const count = Math.min(60, claps * 3);
  for (let i = 0; i < count; i++) {
    clap(ctx.currentTime + Math.random() * 1.6, 0.25 + Math.random() * 0.3, 1100 + Math.random() * 1200);
  }
}
