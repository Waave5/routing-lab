import { ospfActive, ospfStep } from './ospf.js';
import { ripRound } from './rip.js';
import { ROUTERS } from './topology.js';
import { W } from './world.js';

// ---------------- simulation clock ----------------
export function tick() {
  W.events = [];
  for (let i = 0; i < 3; i++) {
    W.time += 10;
    let did = false;
    if (ospfActive() && W.ospf.phase < 5) { ospfStep(); did = true; }
    if (W.time % 30 === 0 && ROUTERS.some(r => W.routers[r].running.rip)) { ripRound(); did = true; }
    if (did) break;
  }
  return W.events;
}
export const busy = () => (ospfActive() && W.ospf.phase < 5) || (ROUTERS.some(r => W.routers[r].running.rip) && !W.rip.converged);
