import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { afterAction, toast } from './app.js';
import { brCheckDone, classifyIos, markStep, pre } from './broken.js';
import { UI } from './state.js';
import { E } from './tasks.js';
import { $, PCN, U, esc } from './util.js';

// ------------------------------------------------------------------ Terminal tab
export function renderTerm() {
  const h = UI.pc, T = UI.term[h], host = NET.W.hosts[h];
  const sub = [['ip', 'Configuración IP'], ['cmd', 'Símbolo del sistema'], ['putty', 'PuTTY (consola)']];
  let body = '';
  if (UI.pcTab === 'ip') {
    body = `<div class="putty">
      <label for="hIp">Dirección IPv4</label><input type="text" class="mono" id="hIp" value="${esc(host.ip || '')}" spellcheck="false">
      <label for="hMask">Máscara de subred</label><input type="text" class="mono" id="hMask" value="${esc(host.len != null ? U.lenToMask(host.len) : '')}" spellcheck="false">
      <label for="hGw">Puerta de enlace</label><input type="text" class="mono" id="hGw" value="${esc(host.gw || '')}" spellcheck="false">
      <span></span><div class="row"><button class="btn primary small" id="hSave">Aceptar</button><span id="hMsg" class="note"></span></div></div>
      <p class="note">Tarjeta de red: ${NET.hostLinkUp(h) ? '<span class="ok-text">conectada</span>' : '<span class="err-text">medios desconectados</span>'} (toma ${host.jack}).</p>`;
  } else if (UI.pcTab === 'cmd') {
    body = `<div class="term"><pre id="tout">${esc(T.cmd)}</pre><div class="in"><span>C:\\Users\\lab&gt;</span><input id="tin" autocomplete="off" spellcheck="false" aria-label="Comando de Windows" placeholder="ping 192.168.30.1"></div></div>
      <p class="note">Comandos: <span class="mono">ping &lt;ip&gt;</span>, <span class="mono">tracert &lt;ip&gt;</span>, <span class="mono">ipconfig</span>, <span class="mono">cls</span>.</p>`;
  } else {
    if (!T.open) {
      body = `<div class="putty"><span class="eyebrow" style="grid-column:1/-1">PuTTY Configuration · Session</span>
        <label>Tipo de conexión</label><span class="mono">Serial</span>
        <label for="pCom">Serial line</label><input type="text" class="mono" id="pCom" value="${esc(T.com)}" spellcheck="false">
        <label for="pSpd">Speed</label><input type="text" class="mono" id="pSpd" value="${esc(T.speed)}" spellcheck="false">
        <span></span><div class="row"><button class="btn primary small" id="pOpen">Open</button></div>
        ${T.err ? `<pre class="err-text mono" style="grid-column:1/-1;margin:0;white-space:pre-wrap">${esc(T.err)}</pre>` : ''}</div>
        <details><summary>Administrador de dispositivos de ${PCN(h)}</summary><div class="mono">▾ Puertos (COM y LPT)<br>&nbsp;&nbsp;&nbsp;USB-to-Serial Comm Port (${host.com})</div></details>
        <p class="note">Parámetros por defecto de los equipos Cisco: 9600 bits por segundo, 8 bits de datos, sin paridad, 1 bit de parada, sin control de flujo.</p>`;
    } else {
      const r = NET.consoleRouterOf(h);
      body = `<div class="row" style="justify-content:space-between"><span class="note mono">${host.com} · ${esc(T.speed)} baud · ${r && !r.wrong ? 'cable de consola en ' + r : 'sin router al otro extremo'}</span><button class="btn small" id="pClose">Cerrar sesión</button></div>
        <div class="term"><pre id="tout">${esc(T.putty)}</pre><div class="in"><input id="tin" autocomplete="off" spellcheck="false" aria-label="Línea de comandos del router" placeholder="Escribe un comando de IOS y pulsa Enter"></div></div>
        <div class="row" id="busyBar" ${T.busy ? '' : 'hidden'} style="color:var(--warn);font-size:12px">El router está intentando resolver la palabra como nombre de dominio y no acepta comandos.<button class="btn small" id="ctrlBrk">Ctrl+Shift+6</button></div>
        <p class="note">Abreviaturas válidas: <span class="mono">en</span>, <span class="mono">conf t</span>, <span class="mono">int g0/0</span>, <span class="mono">sh ip int br</span>. Tab completa una palabra. Usa <span class="mono">?</span> para ver comandos. ↑/↓ recorre el historial.</p>`;
    }
  }
  $('#pane-term').innerHTML = `<div class="row"><div class="seg">${['PC1', 'PC2'].map(x => `<button class="btn small ${UI.pc === x ? 'on' : ''}" data-pc="${x}">${PCN(x)} · puesto ${NET.W.hosts[x].station}</button>`).join('')}</div></div>
    <div class="tabs" role="tablist" style="margin:0 -2px">${sub.map(([k, l]) => `<button class="tab" role="tab" data-pctab="${k}" aria-selected="${UI.pcTab === k}">${l}</button>`).join('')}</div>${body}`;
  const out = $('#tout'); if (out) out.scrollTop = out.scrollHeight;
}
export function termAppend(h, which, text) {
  const T = UI.term[h]; T[which] += text;
  if (T[which].length > 60000) T[which] = T[which].slice(-50000);
  if (UI.tab === 'term' && UI.pc === h && ((which === 'cmd' && UI.pcTab === 'cmd') || (which === 'putty' && UI.pcTab === 'putty' && T.open))) {
    const out = $('#tout'); if (out) { out.textContent = T[which]; out.scrollTop = out.scrollHeight; }
  }
}
export function garble(s) { let o = ''; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); o += c === 10 ? '\n' : String.fromCharCode(0x80 + ((c * 7 + i) % 0x7f)); } return o; }
export function puttyGood(T, h) { return T.speed.trim() === '9600'; }
export function puttySend(h, line) {
  const T = UI.term[h];
  const r = NET.consoleRouterOf(h);
  if (!r || r.wrong) { termAppend(h, 'putty', ''); return; } // nothing answers on the line
  let out = '';
  if (T.attached !== r) { T.attached = r; out = NET.consoleAttach(r); termAppend(h, 'putty', puttyGood(T, h) ? out : garble(out)); if (line === '') return; }
  const res = NET.cli(r, line);
  out = line + '\n' + res;
  termAppend(h, 'putty', puttyGood(T, h) ? out : garble(out));
  classifyIos(line, res);
  if (NET.W.routers[r].sess.pending === 'translating') {
    // IOS is trying to resolve the typo as a host name: the console stays blocked until the DNS timeout (or Ctrl+Shift+6).
    T.busy = setTimeout(() => ctrlBreak(h, true), 9000); renderTermBusy(h);
  }
  afterAction();
}
export function ctrlBreak(h, timeout) {
  const T = UI.term[h]; if (!T.busy) return; clearTimeout(T.busy); T.busy = null;
  const r = T.attached; if (r && NET.W.routers[r].sess.pending === 'translating') { const o = NET.cli(r, ''); termAppend(h, 'putty', '\n' + (puttyGood(T, h) ? o : garble(o))); }
  renderTermBusy(h);
  if (!timeout) toast('Ctrl+Shift+6: búsqueda interrumpida. Para que no vuelva a pasar: no ip domain-lookup.');
}
export function renderTermBusy(h) { const b = $('#busyBar'); if (b && UI.pc === h) b.hidden = !UI.term[h].busy; }
export function drainConsole() {
  const W = NET.W; const msgs = W.consoleOut.splice(0);
  for (const m of msgs) for (const h of ['PC1', 'PC2']) {
    const T = UI.term[h]; if (!T.open) continue; const r = NET.consoleRouterOf(h);
    if (r && !r.wrong && r === m.r && T.attached === r) { T.needPrompt = r; termAppend(h, 'putty', puttyGood(T, h) ? '\n' + m.text : garble('\n' + m.text)); }
  }
  for (const h of ['PC1', 'PC2']) { const T = UI.term[h]; if (T.needPrompt) { const r = T.needPrompt; T.needPrompt = null; if (!NET.W.routers[r].sess.pending) termAppend(h, 'putty', puttyGood(T, h) ? '\n' + NET.prompt(r) : ''); } }
}
export function pcCommand(h, line) {
  const W = NET.W, host = W.hosts[h], t = line.trim(); let out = line + '\n';
  const [c0, a1] = t.split(/\s+/);
  if (!t) out += '';
  else if (c0.toLowerCase() === 'cls') { UI.term[h].cmd = 'C:\\Users\\lab> '; renderTerm(); return; }
  else if (c0.toLowerCase() === 'tracert') { out = NET.hostTrace(h, a1 || '').replace(/^C:\\Users\\lab> /, '') + '\n'; if (a1 && a1 === W.hosts[h === 'PC1' ? 'PC2' : 'PC1'].ip) markStep(4); }
  else if (c0.toLowerCase() === 'ipconfig') {
    markStep(2);
    out += `\nConfiguración IP de Windows\n\nAdaptador de Ethernet Ethernet:\n\n` + (NET.hostLinkUp(h)
      ? `   Dirección IPv4. . . . . . . . . . . . . . : ${host.ip || '(no configurada)'}\n   Máscara de subred . . . . . . . . . . . . : ${host.len != null ? U.lenToMask(host.len) : ''}\n   Puerta de enlace predeterminada . . . . . : ${host.gw || ''}\n`
      : `   Estado de los medios. . . . . . . . . . . : medios desconectados\n`);
  } else if (c0.toLowerCase() === 'ping') {
    const res = NET.hostPing(h, a1 || '');
    out = res.text.replace(/^C:\\Users\\lab> /, '') + '\n';
    const e = E(), P = W.progress, other = h === 'PC1' ? 'PC2' : 'PC1';
    if (a1 === host.gw && res.ok && host.gw === e[h].gw) P[h === 'PC1' ? 'gw1' : 'gw2'] = true;
    if (host.ip && host.len && a1 && U.validIp(a1) && U.sameNet(a1, host.ip, host.len)) markStep(3);
    if (a1 === W.hosts[other].ip) { markStep(6); brCheckDone(res.ok > 0); }
    if (a1 === W.hosts[other].ip && W.hosts[other].ip === e[other].ip) {
      if (!res.ok && NET.ROUTERS.every(r => NET.learnedCount(r) === 0)) P.remoteFail = true;
      if (res.ok) P.e2e = true;
    }
    if (res.trace) Scene.playTrace(res.trace.ev);
  } else out += `"${c0}" no se reconoce como un comando interno o externo,\nprograma o archivo por lotes ejecutable.\n`;
  termAppend(h, 'cmd', out + '\nC:\\Users\\lab> ');
  afterAction();
}
