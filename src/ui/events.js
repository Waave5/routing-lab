import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { afterAction, readXY, renderHint, setTab } from './app.js';
import { brReport, parseCode, renderBrokenFull, startBroken } from './broken.js';
import { doTick } from './clock.js';
import { planRows, renderGuia, renderTasks } from './guide.js';
import { renderRed } from './network.js';
import { UI, boot } from './state.js';
import { ctrlBreak, pcCommand, puttySend, renderTerm } from './terminal.js';
import { renderTop } from './top.js';
import { $ } from './util.js';

// ------------------------------------------------------------------ events
export function bindEvents() {
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.tab) return setTab(t.dataset.tab);
  if (t.dataset.cam) return Scene.camTo(t.dataset.cam);
  if (t.dataset.pc) { UI.pc = t.dataset.pc; renderTerm(); return; }
  if (t.dataset.pctab) { UI.pcTab = t.dataset.pctab; renderTerm(); return; }
  if (t.dataset.act) { UI.act = t.dataset.act; renderGuia(); renderTop(); return; }
  if (t.dataset.mode) { if (UI.mode === t.dataset.mode) return; UI.mode = t.dataset.mode; if (UI.mode === 'guided') { UI.br = null; boot(); } else renderGuia(); return; }
  if (t.dataset.brp) { UI.brProto = t.dataset.brp; renderGuia(); return; }
  if (t.dataset.brn) { UI.brN = +t.dataset.brn; renderGuia(); return; }
  if (t.dataset.selr) { UI.selRouter = t.dataset.selr; renderRed(); return; }
  if (t.dataset.dij) { const r = UI.selRouter, sp = NET.W.ospf.spf[r]; UI.dij[r] = Math.max(0, Math.min(sp.steps.length - 1, (UI.dij[r] ?? sp.steps.length - 1) + (+t.dataset.dij))); renderRed(); return; }
  switch (t.id) {
    case 'cUtp': case 'cCon': UI.cable = t.id === 'cUtp' ? 'utp' : 'console'; $('#cUtp').classList.toggle('on', UI.cable === 'utp'); $('#cCon').classList.toggle('on', UI.cable === 'console'); UI.pending = null; Scene.refreshLeds(); renderHint(); break;
    case 'playBtn': UI.playing = !UI.playing; renderTop(); break;
    case 'stepBtn': doTick(); break;
    case 'resetBtn': boot(); break;
    case 'applyXY': readXY(); boot(); break;
    case 'checkPlan': { const rows = planRows(); rows.forEach((r, i) => UI.planInputs[i] = $('#plan' + i).value); UI.planChecked = true; UI.planOk = rows.every((r, i) => (UI.planInputs[i] || '').trim() === r[4]); renderGuia(); break; }
    case 'hintBtn': UI.hint++; renderTasks(); break;
    case 'brNew': case 'brNew2': readXY(); startBroken(UI.brProto, UI.brN, 1 + Math.floor(Math.random() * 99999)); break;
    case 'brRetry': startBroken(UI.br.proto, UI.br.n, UI.br.seed); break;
    case 'brLoad': { readXY(); const c = parseCode($('#brCodeIn').value); if (!c) { $('#brMsg').textContent = 'Código no válido. Formato: RIP-2-4821 u OSPF-1-77.'; break; } UI.brProto = c.proto; UI.brN = c.n; startBroken(c.proto, c.n, c.seed); break; }
    case 'repBtn': brReport(); break;
    case 'brHint': UI.br.hints++; renderBrokenFull(); break;
    case 'ctrlBrk': ctrlBreak(UI.pc); break;
    case 'hSave': { const r = NET.setHost(UI.pc, $('#hIp').value.trim(), $('#hMask').value.trim(), $('#hGw').value.trim()); const m = $('#hMsg'); m.textContent = r.msg; m.className = r.ok ? 'ok-text' : 'err-text'; afterAction(); break; }
    case 'pOpen': {
      const T = UI.term[UI.pc], host = NET.W.hosts[UI.pc]; T.com = $('#pCom').value.trim(); T.speed = $('#pSpd').value.trim();
      if (T.com.toUpperCase() !== host.com) { T.err = `Unable to open connection to ${T.com}\nUnable to open serial port`; renderTerm(); break; }
      T.err = ''; T.open = true; T.attached = null; T.putty = '';
      renderTerm(); puttySend(UI.pc, ''); $('#tin') && $('#tin').focus(); break;
    }
    case 'pClose': { const T = UI.term[UI.pc]; T.open = false; T.attached = null; renderTerm(); break; }
    case 'unplug': if (UI.selCable) { NET.removeCable(UI.selCable); UI.selCable = null; Scene.rebuildCables(); afterAction(); renderHint(); } break;
    case 'unsel': UI.selCable = null; UI.pending = null; Scene.refreshLeds(); renderHint(); break;
  }
});
document.addEventListener('input', e => { if (e.target.dataset.plan != null) UI.planInputs[e.target.dataset.plan] = e.target.value; });
document.addEventListener('change', e => {
  if (e.target.id === 'showMuted') { UI.showMuted = e.target.checked; renderRed(); }
  if ((e.target.id === 'repDev' || e.target.id === 'repCause') && UI.br) UI.br.sel[e.target.id === 'repDev' ? 'dev' : 'cause'] = e.target.value;
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'tin') {
    const T = UI.term[UI.pc];
    if (e.ctrlKey && e.shiftKey && (e.key === '^' || e.key === '6' || e.code === 'Digit6')) { e.preventDefault(); ctrlBreak(UI.pc); return; }
    if (T.busy) { if (e.key === 'Enter') e.preventDefault(); return; }
    if (e.key === 'Tab' && UI.pcTab === 'putty') { e.preventDefault(); const r = NET.consoleRouterOf(UI.pc); if (r && !r.wrong && T.attached === r && !NET.W.routers[r].sess.pending) e.target.value = NET.complete(r, e.target.value); return; }
    if (e.key === 'Enter') { const v = e.target.value; e.target.value = ''; if (v.trim()) { T.hist.push(v); } T.hi = T.hist.length; if (UI.pcTab === 'cmd') pcCommand(UI.pc, v); else puttySend(UI.pc, v); }
    else if (e.key === 'ArrowUp') { if (T.hi > 0) { T.hi--; e.target.value = T.hist[T.hi]; } e.preventDefault(); }
    else if (e.key === 'ArrowDown') { if (T.hi < T.hist.length) { T.hi++; e.target.value = T.hist[T.hi] || ''; } e.preventDefault(); }
    else if (e.key === 'Tab') e.preventDefault();
    return;
  }
  if (e.key === 'Escape') { UI.pending = null; UI.selCable = null; Scene.refreshLeds(); renderHint(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && UI.selCable && !e.target.closest('input')) { NET.removeCable(UI.selCable); UI.selCable = null; Scene.rebuildCables(); afterAction(); renderHint(); }
});

}
