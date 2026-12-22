// Serve the hand-tracking runtime from our own origin instead of a CDN.
import { cpSync, existsSync, mkdirSync } from "node:fs";
const from = "node_modules/@mediapipe/tasks-vision/wasm";
if (existsSync(from)) {
  mkdirSync("public/mediapipe", { recursive: true });
  cpSync(from, "public/mediapipe", { recursive: true });
}
