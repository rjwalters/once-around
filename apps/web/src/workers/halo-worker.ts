/**
 * Halo Ray-Tracing Web Worker
 *
 * Runs the ice-crystal Monte Carlo (`HaloSim`, Rust/WASM) off the main thread
 * and streams progressively refined halo maps back as RGBA8 images. A new
 * request supersedes any in-flight one: work is split into batches with a
 * macrotask yield between them so newer messages are seen promptly.
 */

import init, { HaloSim } from "../wasm/sky_engine";
import {
  HALO_BATCH_RAYS,
  HALO_FIRST_BATCH_RAYS,
  HALO_GRID_HEIGHT,
  HALO_GRID_WIDTH,
  HALO_TOTAL_RAYS,
  type CrystalMix,
} from "../sky-effects-config";

export interface HaloRequest {
  type: "trace";
  seq: number;
  sourceAltDeg: number;
  mix: CrystalMix;
}

export interface HaloResult {
  type: "result";
  seq: number;
  sourceAltDeg: number;
  rays: number;
  width: number;
  height: number;
  rgba: Uint8Array;
}

let sim: HaloSim | null = null;
let ready: Promise<void> | null = null;
let currentSeq = -1;

function ensureReady(): Promise<void> {
  if (!ready) {
    ready = init().then(() => {
      sim = new HaloSim(HALO_GRID_WIDTH, HALO_GRID_HEIGHT, 1729);
    });
  }
  return ready;
}

const yieldToMessages = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function run(req: HaloRequest): Promise<void> {
  await ensureReady();
  if (req.seq !== currentSeq || !sim) return;
  const m = req.mix;
  sim.reset(req.sourceAltDeg, m.random, m.plates, m.columns, m.plateTiltDeg, m.columnTiltDeg);
  let batch = HALO_FIRST_BATCH_RAYS;
  while (sim.rays() < HALO_TOTAL_RAYS) {
    sim.trace(batch);
    batch = HALO_BATCH_RAYS;
    const rgba = sim.encode_rgba8();
    const result: HaloResult = {
      type: "result",
      seq: req.seq,
      sourceAltDeg: req.sourceAltDeg,
      rays: sim.rays(),
      width: HALO_GRID_WIDTH,
      height: HALO_GRID_HEIGHT,
      rgba,
    };
    (self as unknown as Worker).postMessage(result, [rgba.buffer]);
    await yieldToMessages();
    if (req.seq !== currentSeq) return; // superseded
  }
}

self.onmessage = (event: MessageEvent<HaloRequest>) => {
  if (event.data.type !== "trace") return;
  currentSeq = event.data.seq;
  run(event.data).catch((e) => console.error("[HaloWorker]", e));
};
