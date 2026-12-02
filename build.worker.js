// Module worker: builds the parametric parts off the UI thread. Only the latest queued job runs.
import { build } from './geom.js';

let wasm = null;
const ready = import('https://cdn.jsdelivr.net/npm/manifold-3d@3.0.1/manifold.js')
  .then(m => m.default()).then(w => { w.setup(); wasm = w; });
// original spring slider + finger clip meshes from the reference 3MF (used as-is)
let orig = null;
const origReady = fetch('./mech_original.json').then(r => r.json()).then(j => { orig = j; });

let busy = false, queued = null;
onmessage = ({ data }) => { queued = data; pump(); };

async function pump() {
  if (busy || !queued) return;
  const job = queued; queued = null; busy = true;
  try {
    await ready; await origReady;
    const t0 = performance.now();
    const out = build(wasm, job.params, { orig });
    const transfer = Object.values(out.meshes).flatMap(m => [m.pos.buffer, m.idx.buffer]);
    postMessage({ id: job.id, ...out, ms: performance.now() - t0 }, transfer);
  } catch (e) {
    postMessage({ id: job.id, error: String(e && e.stack || e) });
  }
  busy = false;
  pump();
}
