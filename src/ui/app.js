import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { renderGuia, renderTasks } from './guide.js';
import { renderRed } from './network.js';
import { renderRef } from './reference.js';
import { UI } from './state.js';
import { drainConsole, paintTerm, renderTerm, terminalsExport } from './terminal.js';
import { applySearch } from './topomenu.js';
import { renderTop } from './top.js';
import { $, downloadText } from './util.js';

// ------------------------------------------------------------------ glue
export function renderAll() { renderTop(); renderGuia(); if (UI.tab === 'term') renderTerm(); if (UI.tab === 'red') renderRed(); if (UI.tab === 'ref') renderRef(); renderHint(); }
export function afterAction() {
  drainConsole(); renderTop(); renderTasks();
  if (UI.tab === 'term' && UI.pcTab === 'putty' && UI.term[UI.pc] && UI.term[UI.pc].open) paintTerm(UI.pc);
  if (UI.tab === 'red') renderRed();
  if (Scene) Scene.refreshLeds();
}
// Descarga en .md el cableado conectado actual de la jaula (botón de la barra del stage).
export function exportCables() {
  const text = NET.cablingExport();
  downloadText(`cableado-${NET.W.topo}-t${NET.W.time}.md`, text);
  toast(`Cableado exportado: ${NET.W.cables.length} cable(s) conectado(s).`);
}
// Descarga en .md los comandos ejecutados en las terminales (consola IOS + símbolo del sistema).
export function exportTerms() {
  const text = terminalsExport();
  downloadText(`terminales-${NET.W.topo}-t${NET.W.time}.md`, text);
  const n = NET.W.pcs.reduce((k, h) => k + (UI.term[h]?.cmds || []).length, 0);
  toast(`Terminales exportadas: ${n} comando(s).`);
}
export function setTab(t) {
  UI.tab = t; document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  for (const p of ['guia', 'term', 'red', 'ref']) $('#pane-' + p).hidden = p !== t;
  if (t === 'term') UI.wantFocus = true;
  applySearch();
  // phones / narrow windows: the panel is below the 3D view; bring it into sight
  // after the panel has re-rendered and taken focus, or the scroll gets cancelled
  if (window.innerWidth <= 1000) setTimeout(() => $('.side').scrollIntoView({ block: 'start' }), 60);
  if (t === 'term') renderTerm(); if (t === 'red') renderRed(); if (t === 'guia') renderGuia(); if (t === 'ref') renderRef();
}
export function readXY() { const x = $('#inX'), y = $('#inY'); if (!x || !y) return; UI.X = Math.max(1, Math.min(9, +x.value || 1)); UI.Y = Math.max(1, Math.min(30, +y.value || 1)); }
export let toastT;
export function toast(msg, ms = 3800) { const el = $("#toast"); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, ms); }
export function renderHint() {
  const hb = $('#hintbar');
  if (UI.selCable) { const c = NET.W.cables.find(x => x.id === UI.selCable); if (c) { hb.innerHTML = `<span>Cable ${NET.cableName(c)}: <b class="mono">${NET.label(c.a)}</b> ↔ <b class="mono">${NET.label(c.b)}</b></span><button class="btn small" id="unplug">Desconectar</button><button class="btn small" id="unsel">Cerrar</button>`; return; } UI.selCable = null; }
  if (UI.pending) { hb.innerHTML = `<span>Extremo 1: <b class="mono">${NET.label(UI.pending)}</b>. Ahora haz clic en el otro extremo del cable ${UI.cable === 'console' ? 'de consola' : UI.cable === 'cross' ? 'cruzado' : 'directo'}.</span><button class="btn small" id="unsel">Cancelar (Esc)</button>`; return; }
  hb.innerHTML = `<span>Elige el tipo de cable y haz clic en dos puertos para conectarlos. Clic en un cable para retirarlo. Clic en un PC para abrir su terminal.</span>`;
}
