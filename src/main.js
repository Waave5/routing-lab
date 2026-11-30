// NETLAB · La Jaula — entry point.
import './styles.css';
import * as NET from './engine/index.js';
import { UI, freshTerms } from './ui/state.js';
import { bindEvents } from './ui/events.js';
import { renderAll } from './ui/app.js';
import { doTick } from './ui/clock.js';
import { initScene } from './scene/index.js';
import { initOnboarding } from './ui/onboarding.js';
import { initTopoMenuAndSearch } from './ui/topomenu.js';

NET.init(UI.X, UI.Y);
freshTerms();
bindEvents();
initTopoMenuAndSearch();
const scene = initScene();
scene.rebuildCables();
renderAll();
initOnboarding();
// simulation clock: one engine step every 1.8 s while playing and visible
setInterval(() => { if (UI.playing && !document.hidden) doTick(); }, 1800);
