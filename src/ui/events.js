import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { afterAction, exportCables, exportTerms, readXY, renderHint, setTab } from './app.js';
import { brReport, parseCode, renderBrokenFull, startBroken } from './broken.js';
import { doTick } from './clock.js';
import { TOPOS, planOk1, planRows, renderGuia, renderTasks } from './guide.js';
import { renderRed } from './network.js';
import { UI, boot } from './state.js';
import { ctrlBreak, focusTerm, pcCommand, puttySend, renderTerm } from './terminal.js';
import { renderTop } from './top.js';
import { $ } from './util.js';
import { topoMenu } from './topomenu.js';

// ------------------------------------------------------------------ events
// has the student done anything that a reset would throw away?
const worked = () => NET.W.cables.length > 0 || NET.ROUTERS.some(r => NET.W.visited[r]) || NET.W.pcs.some(h => NET.W.hosts[h].ip || NET.W.hosts[h].v6);
export function bindEvents() {
document.addEventListener('click', e => {
  // clicking anywhere in the terminal window types into it, like a real PuTTY / cmd window
  if (e.target.closest('[data-focus]') && !e.target.closest('button') && !String(window.getSelection() || '')) focusTerm();
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.tab) return setTab(t.dataset.tab);
  if (t.dataset.cam) { document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('on', b === t)); return Scene.camTo(t.dataset.cam); }
  if (t.dataset.pc) { UI.pc = t.dataset.pc; UI.wantFocus = true; renderTerm(); return; }
  if (t.dataset.pctab) { UI.pcTab = t.dataset.pctab; UI.wantFocus = true; renderTerm(); return; }
  if (t.dataset.topo) { const T = TOPOS.find(x => x.id === t.dataset.topo); if (T.id === NET.W.topo && UI.mode === 'guided') return; if (worked() && !confirm(`Cambiar a la ${T.name} reinicia la jaula: se borran cables y configuración. ¿Continuar?`)) return; UI.act = T.acts[0][0]; UI.mode = 'guided'; UI.br = null; boot(); return; }
  if (t.dataset.act) { if (UI.mode === 'broken') { if (!confirm('Para hacer el montaje guiado se sale del reto Jaula rota y se reinicia la jaula. ¿Continuar?')) return; UI.act = t.dataset.act; UI.mode = 'guided'; UI.br = null; boot(); return; } const nt = NET.topoOf(t.dataset.act) !== NET.W.topo; if (nt && worked() && !confirm('Esta actividad usa otra topología: se reinicia la jaula (se borran cables y configuración). ¿Continuar?')) return; UI.act = t.dataset.act; if (nt) boot(); else { renderGuia(); renderTop(); } return; }
  if (t.dataset.mode && t.closest('#topoMenu')) setTab('guia');
  if (t.dataset.mode) { if (UI.mode === t.dataset.mode) return; UI.mode = t.dataset.mode; if (UI.mode === 'guided') { UI.br = null; boot(); } else { renderGuia(); renderTop(); } return; }
  if (t.dataset.brp) { UI.brProto = t.dataset.brp; renderGuia(); return; }
  if (t.dataset.brn) { UI.brN = +t.dataset.brn; renderGuia(); return; }
  if (t.dataset.selr) { UI.selRouter = t.dataset.selr; renderRed(); return; }
  if (t.dataset.dij) { const r = UI.selRouter, sp = NET.W.ospf.spf[r]; UI.dij[r] = Math.max(0, Math.min(sp.steps.length - 1, (UI.dij[r] ?? sp.steps.length - 1) + (+t.dataset.dij))); renderRed(); return; }
  switch (t.id) {
    case 'cDir': case 'cCru': case 'cCon': UI.cable = { cDir: 'straight', cCru: 'cross', cCon: 'console' }[t.id]; for (const [id, k] of [['cDir', 'straight'], ['cCru', 'cross'], ['cCon', 'console']]) $('#' + id).classList.toggle('on', UI.cable === k); UI.pending = null; Scene.refreshLeds(); renderHint(); break;
    case 'topoBtn': topoMenu(); break;
    case 'playBtn': UI.playing = !UI.playing; renderTop(); break;
    case 'stepBtn': doTick(); break;
    case 'resetBtn': if (worked() && !confirm('¿Reiniciar la jaula? Se borran todos los cables y la configuración de los routers y los PCs.')) break; boot(); break;
    case 'applyXY': { const x = $('#inX'), y = $('#inY'); if ((+x.value !== UI.X || +y.value !== UI.Y) && worked() && !confirm('Cambiar la sección o el grupo reinicia la jaula: se borran los cables y la configuración. ¿Continuar?')) { x.value = UI.X; y.value = UI.Y; break; } readXY(); boot(); break; }
    case 'checkPlan': { const rows = planRows(); rows.forEach((r, i) => UI.planInputs[i] = $('#plan' + i).value); UI.planChecked = true; UI.planOk = rows.every((r, i) => planOk1(UI.planInputs[i], r[4])); renderGuia(); break; }
    case 'hintBtn': UI.hint++; renderTasks(); break;
    case 'brNew': case 'brNew2': readXY(); startBroken(UI.brProto, UI.brN, 1 + Math.floor(Math.random() * 99999)); break;
    case 'brRetry': startBroken(UI.br.proto, UI.br.n, UI.br.seed); break;
    case 'brLoad': { readXY(); const c = parseCode($('#brCodeIn').value); if (!c) { $('#brMsg').textContent = 'Código no válido. Formato: RIP-2-4821 u OSPF-1-77.'; break; } UI.brProto = c.proto; UI.brN = c.n; startBroken(c.proto, c.n, c.seed); break; }
    case 'repBtn': brReport(); break;
    case 'brHint': UI.br.hints++; renderBrokenFull(); break;
    case 'ctrlBrk': ctrlBreak(UI.pc); break;
    case 'hSave': { const r = NET.W.topo === 't2' ? NET.setHost6(UI.pc, $('#hIp').value.trim(), $('#hMask').value.trim(), $('#hGw').value.trim()) : NET.setHost(UI.pc, $('#hIp').value.trim(), $('#hMask').value.trim(), $('#hGw').value.trim()); const m = $('#hMsg'); m.textContent = r.msg; m.className = r.ok ? 'ok-text' : 'err-text'; afterAction(); break; }
    case 'pOpen': {
      const T = UI.term[UI.pc], host = NET.W.hosts[UI.pc]; T.com = $('#pCom').value.trim(); T.speed = $('#pSpd').value.trim();
      if (T.com.toUpperCase() !== host.com) { T.err = `Unable to open connection to ${T.com}\nUnable to open serial port`; renderTerm(); break; }
      T.err = ''; T.open = true; T.attached = null; T.putty = ''; T.seenCom = true;
      renderTerm(); puttySend(UI.pc, ''); $('#tin') && $('#tin').focus(); break;
    }
    case 'pClose': { const T = UI.term[UI.pc]; T.open = false; T.attached = null; renderTerm(); break; }
    case 'unplug': if (UI.selCable) { NET.removeCable(UI.selCable); UI.selCable = null; Scene.rebuildCables(); afterAction(); renderHint(); } break;
    case 'unsel': UI.selCable = null; UI.pending = null; Scene.refreshLeds(); renderHint(); break;
    case 'exportCables': exportCables(); break;
    case 'exportTerms': exportTerms(); break;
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
    if (e.ctrlKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && UI.pcTab === 'putty') {
      // Ctrl+Z: IOS runs what is on the line, then leaves configuration mode
      e.preventDefault(); const v = e.target.value; e.target.value = ''; if (v.trim()) { T.hist.push(v); T.hi = T.hist.length; puttySend(UI.pc, v); }
      const r = T.attached, m = r && NET.W.routers[r].sess.mode; if (m && m !== 'user' && m !== 'priv') puttySend(UI.pc, '^Z'); return;
    }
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
