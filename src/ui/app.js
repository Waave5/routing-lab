import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { renderGuia, renderTasks } from './guide.js';
import { renderRed } from './network.js';
import { renderRef } from './reference.js';
import { UI } from './state.js';
import { drainConsole, renderTerm } from './terminal.js';
import { renderTop } from './top.js';
import { $ } from './util.js';

// ------------------------------------------------------------------ glue
export function renderAll() { renderTop(); renderGuia(); if (UI.tab === 'term') renderTerm(); if (UI.tab === 'red') renderRed(); if (UI.tab === 'ref') renderRef(); renderHint(); }
export function afterAction() {
  drainConsole(); renderTop(); renderTasks();
  if (UI.tab === 'red') renderRed();
  if (Scene) Scene.refreshLeds();
}
export function setTab(t) {
  UI.tab = t; document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  for (const p of ['guia', 'term', 'red', 'ref']) $('#pane-' + p).hidden = p !== t;
  if (t === 'term') renderTerm(); if (t === 'red') renderRed(); if (t === 'guia') renderGuia(); if (t === 'ref') renderRef();
}
export function readXY() { const x = $('#inX'), y = $('#inY'); if (!x || !y) return; UI.X = Math.max(1, Math.min(9, +x.value || 1)); UI.Y = Math.max(1, Math.min(30, +y.value || 1)); }
export let toastT;
export function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 3800); }
export function renderHint() {
  const hb = $('#hintbar');
  if (UI.selCable) { const c = NET.W.cables.find(x => x.id === UI.selCable); if (c) { hb.innerHTML = `<span>Cable ${c.type === 'utp' ? 'UTP' : 'de consola'}: <b class="mono">${NET.label(c.a)}</b> ↔ <b class="mono">${NET.label(c.b)}</b></span><button class="btn small" id="unplug">Desconectar</button><button class="btn small" id="unsel">Cerrar</button>`; return; } UI.selCable = null; }
  if (UI.pending) { hb.innerHTML = `<span>Extremo 1: <b class="mono">${NET.label(UI.pending)}</b>. Ahora haz clic en el otro extremo del cable ${UI.cable === 'utp' ? 'UTP' : 'de consola'}.</span><button class="btn small" id="unsel">Cancelar (Esc)</button>`; return; }
  hb.innerHTML = `<span>Elige el tipo de cable y haz clic en dos puertos para conectarlos. Clic en un cable para retirarlo. Clic en un PC para abrir su terminal.</span>`;
}
