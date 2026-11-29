import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { afterAction } from './app.js';

// ------------------------------------------------------------------ simulation clock
export function doTick() { const ev = NET.tick(); Scene.playEvents(ev); afterAction(); }
