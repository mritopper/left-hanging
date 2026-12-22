import { normalise, readPose, type Point } from "./hand";
import type { Pose } from "./types";

export type Frame = {
  pose: Pose | null;
  /** Normalised hand, mirrored like a mirror. Null when there is nothing to draw. */
  points: number[] | null;
  /** Palm centre, 0 to 1 across the frame. */
  x: number;
  y: number;
};
export const NO_HAND: Frame = { pose: null, points: null, x: 0.5, y: 0.5 };

const MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

type Source = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement;

export function toFrame(raw: Point[] | undefined, width: number, height: number): Frame {
  if (!raw || raw.length !== 21) return NO_HAND;
  const aspect = width / height;
  const points = raw.map((p) => ({ x: (1 - p.x) * aspect, y: p.y }));
  return {
    pose: readPose(points),
    points: normalise(points),
    x: 1 - (raw[0].x + raw[9].x) / 2,
    y: (raw[0].y + raw[9].y) / 2,
  };
}

type Finder = { find(source: Source, at: number): Frame };
let loading: Promise<Finder> | null = null;

/**
 * Finds one hand in a picture. Runs entirely in this browser. It is a large download, so the page
 * asks for it early and keeps the one copy.
 */
export function loadHandFinder(): Promise<Finder> {
  loading ??= createFinder().catch((e) => {
    loading = null; // let the next click try again
    throw e;
  });
  return loading;
}

async function createFinder(): Promise<Finder> {
  const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks("/mediapipe");
  const make = (delegate: "GPU" | "CPU") =>
    HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: "VIDEO",
      numHands: 1,
    });
  const finder = await make("GPU").catch(() => make("CPU"));
  return {
    find(source: Source, at: number): Frame {
      const [w, h] =
        source instanceof HTMLVideoElement
          ? [source.videoWidth, source.videoHeight]
          : source instanceof HTMLImageElement
            ? [source.naturalWidth, source.naturalHeight]
            : [source.width, source.height];
      return toFrame(finder.detectForVideo(source, at).landmarks[0], w, h);
    },
  };
}

export async function watchCamera(video: HTMLVideoElement, onFrame: (f: Frame) => void) {
  loadHandFinder().catch(() => {}); // while the visitor answers the permission question
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
  let finder: Finder;
  try {
    video.srcObject = stream;
    await video.play();
    finder = await loadHandFinder();
  } catch (e) {
    stopTracks();
    throw e;
  }
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const tick = () => {
    if (stopped) return;
    const began = performance.now();
    if (video.readyState >= 2) onFrame(finder.find(video, began));
    timer = setTimeout(tick, Math.max(10, 60 - (performance.now() - began)));
  };
  tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    stopTracks();
  };
}
