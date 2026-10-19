// Puts the MediaPipe Face Landmarker runtime where the browser can load it:
// copies the WASM files out of node_modules (so they always match the
// installed package version) and downloads the model once. Both land in
// public/mediapipe/, which is gitignored. Runs before `dev` and `build`.

import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const MODEL_SHA256 =
  "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff";

const webRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(webRoot, "public", "mediapipe");
const wasmOut = path.join(outDir, "wasm");
const modelOut = path.join(outDir, "face_landmarker.task");

const require = createRequire(import.meta.url);
const wasmSrc = path.dirname(
  require.resolve("@mediapipe/tasks-vision/vision_wasm_internal.wasm"),
);

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

await mkdir(wasmOut, { recursive: true });
for (const file of await readdir(wasmSrc)) {
  await copyFile(path.join(wasmSrc, file), path.join(wasmOut, file));
}

const existing = await readFile(modelOut).catch(() => null);
if (!existing || sha256(existing) !== MODEL_SHA256) {
  console.log("Downloading Face Landmarker model (~3.7 MB)...");
  const response = await fetch(MODEL_URL);
  if (!response.ok) {
    throw new Error(`Model download failed: ${response.status} ${MODEL_URL}`);
  }
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== MODEL_SHA256) {
    throw new Error("Downloaded model failed its checksum; not saving it.");
  }
  await writeFile(modelOut, data);
}
