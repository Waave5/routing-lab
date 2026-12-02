import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { renderAll } from './app.js';
import { startBroken } from './broken.js';

// ------------------------------------------------------------------ UI state
export const UI = {
  X: 1, Y: 1, act: 'rip', tab: 'guia', cable: 'straight', pending: null, selCable: null, playing: true,
  planInputs: {}, planChecked: false, planOk: false, hint: 0, hintTask: null,
  pc: 'PC1', pcTab: 'ip', term: {}, selRouter: 'R2', dij: {}, showMuted: false,
  mode: 'guided', brProto: 'rip', brN: 2, br: null,
};
export function freshTerms() {
  for (const h of NET.PCS) UI.term[h] = { cmd: 'C:\\Users\\lab> ', putty: '', open: false, com: 'COM1', speed: '9600', err: '', attached: null, hist: [], hi: 0, cmds: [] };
}
export function boot() {
  if (UI.mode === 'broken' && UI.br) return startBroken(UI.br.proto, UI.br.n, UI.br.seed);
  NET.init(UI.X, UI.Y, NET.topoOf(UI.act)); freshTerms(); if (!NET.W.pcs.includes(UI.pc)) UI.pc = NET.W.pcs[0]; UI.pending = null; UI.selCable = null; UI.planChecked = false; UI.planOk = false; UI.hint = 0; UI.dij = {};
  UI.planInputs = {};
  if (Scene) Scene.rebuildCables();
  renderAll();
}
