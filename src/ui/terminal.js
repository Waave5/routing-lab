import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { afterAction, toast } from './app.js';
import { brCheckDone, classifyIos, markStep } from './broken.js';
import { UI } from './state.js';
import { E } from './tasks.js';
import { $, PCN, U, esc } from './util.js';

const CMD_PROMPT = 'C:\\Users\\lab> ';

// ------------------------------------------------------------------ Terminal tab
// What answers on the PC's serial port right now, in words the student can act on.
export function consoleState(h) {
  const T = UI.term[h], r = NET.consoleRouterOf(h);
  if (!r) return { ok: false, msg: `No hay ningún cable de consola en el puerto serial (COM) de ${PCN(h)}. En la jaula: elige «Cable de consola», haz clic en el puerto serial del PC y después en el puerto CONSOLE (celeste) del router.` };
  if (r.wrong) return { ok: false, msg: `El cable de consola de ${PCN(h)} está en ${NET.label(r.wrong)}, no en un puerto CONSOLE. Por ahí no responde ningún router: muévelo al puerto CONSOLE (celeste).` };
  if (!puttyGood(T)) return { ok: true, r, warn: `Llegan caracteres extraños: la velocidad (Speed) no coincide con la del router. Los equipos Cisco usan 9600. Cierra la sesión y ábrela otra vez con 9600.` };
  if (T.attached !== r) return { ok: true, r, warn: `El cable llega a ${r}. Pulsa Enter para despertar la consola.` };
  return { ok: true, r };
}
// The last line of the output is the live prompt: show it in front of the input instead of twice.
function split(text, promptStr) {
  if (promptStr && text.endsWith(promptStr)) return [text.slice(0, -promptStr.length), promptStr];
  return [text, ''];
}
function livePrompt(h) {
  const T = UI.term[h];
  if (UI.pcTab === 'cmd') return CMD_PROMPT;
  const r = T.attached; if (!r || !puttyGood(T) || T.busy) return '';
  const R = NET.W.routers[r]; if (!R.booted || R.sess.pending) return '';
  return NET.prompt(r);
}
export function paintTerm(h) {
  if (UI.tab !== 'term' || UI.pc !== h) return;
  const T = UI.term[h], out = $('#tout'), lab = $('#tprompt'); if (!out) return;
  const text = UI.pcTab === 'cmd' ? T.cmd : T.putty;
  const [body, p] = split(text, livePrompt(h));
  out.textContent = body; if (lab) lab.textContent = p.trimEnd();
  out.scrollTop = out.scrollHeight;
  const st = $('#tstate');
  if (st && UI.pcTab === 'putty' && T.open) {
    const s = consoleState(h);
    st.hidden = s.ok && !s.warn; st.className = 'termnote ' + (s.ok ? 'warn' : 'err'); st.textContent = s.ok ? (s.warn || '') : s.msg;
    const hd = $('#thead'); if (hd) hd.textContent = `${NET.W.hosts[h].com} · ${T.speed} baud · ${s.ok ? 'cable de consola en ' + s.r : 'ningún router al otro extremo'}`;
  }
}
export function renderTerm() {
  const h = UI.pc, T = UI.term[h], host = NET.W.hosts[h];
  const prev = $('#tin'), keep = prev ? prev.value : '', hadFocus = prev && document.activeElement === prev;
  const sub = [['ip', 'Configuración IP'], ['cmd', 'Símbolo del sistema'], ['putty', 'PuTTY (consola)']];
  let body = '';
  if (UI.pcTab === 'ip' && NET.W.topo === 't2') {
    const v = host.v6 || {};
    body = `<div class="putty"><span class="eyebrow" style="grid-column:1/-1">Protocolo de Internet versión 6 (TCP/IPv6)</span>
      <label for="hIp">Dirección IPv6</label><input type="text" class="mono" id="hIp" value="${esc(v.addr ? NET.fmt6(NET.parse6(v.addr), false) : '')}" spellcheck="false" placeholder="2002:abcd:1435:c1::…">
      <label for="hMask">Longitud del prefijo de subred</label><input type="text" class="mono" id="hMask" value="${esc(v.len != null ? String(v.len) : '64')}" spellcheck="false">
      <label for="hGw">Puerta de enlace predeterminada</label><input type="text" class="mono" id="hGw" value="${esc(v.gw ? NET.fmt6(NET.parse6(v.gw), false) : '')}" spellcheck="false">
      <span></span><div class="row"><button class="btn primary small" id="hSave">Aceptar</button><span id="hMsg" class="note"></span></div></div>
      <p class="note">Tarjeta de red: ${NET.hostLinkUp(h) ? '<span class="ok-text">conectada</span>' : '<span class="err-text">medios desconectados</span>'} (toma ${host.jack}). La dirección link-local (fe80::…) se genera sola.</p>
      <p class="note">Después de guardar, prueba en <b>Símbolo del sistema</b> con <span class="mono">ipconfig</span> y <span class="mono">ping</span> a una dirección IPv6.</p>`;
  } else if (UI.pcTab === 'ip') {
    body = `<div class="putty">
      <label for="hIp">Dirección IPv4</label><input type="text" class="mono" id="hIp" value="${esc(host.ip || '')}" spellcheck="false">
      <label for="hMask">Máscara de subred</label><input type="text" class="mono" id="hMask" value="${esc(host.len != null ? U.lenToMask(host.len) : '')}" spellcheck="false">
      <label for="hGw">Puerta de enlace</label><input type="text" class="mono" id="hGw" value="${esc(host.gw || '')}" spellcheck="false">
      <span></span><div class="row"><button class="btn primary small" id="hSave">Aceptar</button><span id="hMsg" class="note"></span></div></div>
      <p class="note">Tarjeta de red: ${NET.hostLinkUp(h) ? '<span class="ok-text">conectada</span>' : '<span class="err-text">medios desconectados</span>'} (toma ${host.jack}).</p>
      <p class="note">Después de guardar, prueba en <b>Símbolo del sistema</b> con <span class="mono">ipconfig</span> y <span class="mono">ping</span>.</p>`;
  } else if (UI.pcTab === 'cmd') {
    body = `<div class="term" data-focus><pre id="tout"></pre><div class="in"><span id="tprompt"></span><input id="tin" autocomplete="off" spellcheck="false" aria-label="Comando de Windows" placeholder="escribe aquí, p. ej. ipconfig"></div></div>
      <p class="note">Comandos: <span class="mono">ping &lt;ip&gt;</span>, <span class="mono">tracert &lt;ip&gt;</span>, <span class="mono">ipconfig</span>, <span class="mono">arp -a</span>, <span class="mono">cls</span>. ↑/↓ recorre el historial.</p>`;
  } else if (!T.open) {
    const s = consoleState(h);
    body = `<div class="putty"><span class="eyebrow" style="grid-column:1/-1">PuTTY Configuration · Session</span>
        <label>Tipo de conexión</label><span class="mono">Serial</span>
        <label for="pCom">Serial line</label><input type="text" class="mono" id="pCom" value="${esc(T.com)}" spellcheck="false">
        <label for="pSpd">Speed</label><input type="text" class="mono" id="pSpd" value="${esc(T.speed)}" spellcheck="false">
        <span></span><div class="row"><button class="btn primary small" id="pOpen">Open</button></div>
        ${T.err ? `<pre class="err-text mono" style="grid-column:1/-1;margin:0;white-space:pre-wrap">${esc(T.err)}</pre>` : ''}</div>
        ${s.ok ? '' : `<p class="termnote err">${esc(s.msg)}</p>`}
        <details ${T.err || !T.seenCom ? 'open' : ''}><summary>Administrador de dispositivos de ${PCN(h)} (aquí ves qué COM usar)</summary><div class="mono">▾ Puertos (COM y LPT)<br>&nbsp;&nbsp;&nbsp;USB-to-Serial Comm Port (${host.com})</div></details>
        <p class="note">Parámetros por defecto de los equipos Cisco: 9600 bits por segundo, 8 bits de datos, sin paridad, 1 bit de parada, sin control de flujo.</p>`;
  } else {
    body = `<div class="row" style="justify-content:space-between"><span class="note mono" id="thead"></span><button class="btn small" id="pClose">Cerrar sesión</button></div>
        <p class="termnote" id="tstate" hidden></p>
        <div class="term" data-focus><pre id="tout"></pre><div class="in"><span id="tprompt"></span><input id="tin" autocomplete="off" spellcheck="false" aria-label="Línea de comandos del router" placeholder="escribe un comando de IOS y pulsa Enter"></div></div>
        <div class="row" id="busyBar" ${T.busy ? '' : 'hidden'} style="color:var(--warn);font-size:12px">El router está intentando resolver la palabra como nombre de dominio y no acepta comandos.<button class="btn small" id="ctrlBrk">Ctrl+Shift+6</button></div>
        <p class="note">Abreviaturas válidas: <span class="mono">en</span>, <span class="mono">conf t</span>, <span class="mono">int g0/0</span>, <span class="mono">sh ip int br</span>. Tab completa una palabra. <span class="mono">?</span> muestra las opciones (también después de una palabra: <span class="mono">show ?</span>). Ctrl+Z sale del modo configuración. ↑/↓ recorre el historial.</p>`;
  }
  $('#pane-term').innerHTML = `<div class="row"><div class="seg">${NET.W.pcs.map(x => `<button class="btn small ${UI.pc === x ? 'on' : ''}" data-pc="${x}">${PCN(x)} · puesto ${NET.W.hosts[x].station}</button>`).join('')}</div></div>
    <div class="tabs" role="tablist" style="margin:0 -2px">${sub.map(([k, l]) => `<button class="tab" role="tab" data-pctab="${k}" aria-selected="${UI.pcTab === k}">${l}</button>`).join('')}</div>${body}`;
  paintTerm(h);
  const tin = $('#tin');
  if (tin) { tin.value = keep && hadFocus ? keep : ''; if (hadFocus || UI.wantFocus) focusTerm(); }
  UI.wantFocus = false;
}
export function focusTerm() {
  const tin = $('#tin'); if (!tin || UI.tab !== 'term') return;
  // on phones, only focus when the student asked for it (it opens the on-screen keyboard)
  tin.focus({ preventScroll: true });
}
export function termAppend(h, which, text) {
  const T = UI.term[h]; T[which] += text;
  if (T[which].length > 60000) T[which] = T[which].slice(-50000);
  if (UI.tab === 'term' && UI.pc === h && ((which === 'cmd' && UI.pcTab === 'cmd') || (which === 'putty' && UI.pcTab === 'putty' && T.open))) paintTerm(h);
}
export function garble(s) { let o = ''; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); o += c === 10 ? '\n' : String.fromCharCode(0x80 + ((c * 7 + i) % 0x7f)); } return o; }
export function puttyGood(T) { return T.speed.trim() === '9600'; }
export function puttySend(h, line) {
  const T = UI.term[h];
  const r = NET.consoleRouterOf(h);
  if (!r || r.wrong) {
    // Real PuTTY shows nothing: no router is on the other end of the line. Say so instead of staying silent.
    paintTerm(h); const st = $('#tstate'); if (st && line) { st.classList.remove('flash'); void st.offsetWidth; st.classList.add('flash'); }
    return;
  }
  if (!puttyGood(T)) {
    // At the wrong speed the router receives noise: nothing it can execute. Show what comes back: noise.
    termAppend(h, 'putty', garble((line || ' ') + '\n'));
    return;
  }
  const sent = (line || '').trim();
  if (sent) (T.cmds = T.cmds || []).push(sent);
  let out = '';
  if (T.attached !== r) { T.attached = r; out = NET.consoleAttach(r); termAppend(h, 'putty', out); afterAction(); if (line === '') return; }
  let res;
  try { res = NET.cli(r, line); }
  catch (err) { console.error(err); res = `% NETLAB: error interno del simulador con «${line}». Avísale a los desarrolladores.\n${NET.prompt(r)}`; }
  termAppend(h, 'putty', line + '\n' + res);
  classifyIos(line, res);
  const S = NET.W.routers[r].sess;
  if (S.refill != null) { const tin = $('#tin'); if (tin) tin.value = S.refill; S.refill = null; }
  if (S.pending === 'translating') {
    // IOS is trying to resolve the typo as a host name: the console stays blocked until the DNS timeout (or Ctrl+Shift+6).
    T.busy = setTimeout(() => ctrlBreak(h, true), 9000); renderTermBusy(h);
  }
  afterAction();
}
export function ctrlBreak(h, timeout) {
  const T = UI.term[h]; if (!T.busy) return; clearTimeout(T.busy); T.busy = null;
  const r = T.attached; if (r && NET.W.routers[r].sess.pending === 'translating') { const o = NET.cli(r, ''); termAppend(h, 'putty', '\n' + (puttyGood(T) ? o : garble(o))); }
  renderTermBusy(h); paintTerm(h);
  if (!timeout) toast('Ctrl+Shift+6: búsqueda interrumpida. Para que no vuelva a pasar: no ip domain-lookup.');
}
export function renderTermBusy(h) { const b = $('#busyBar'); if (b && UI.pc === h) b.hidden = !UI.term[h].busy; }
export function drainConsole() {
  const W = NET.W; const msgs = W.consoleOut.splice(0);
  for (const m of msgs) for (const h of NET.W.pcs) {
    const T = UI.term[h]; if (!T.open) continue; const r = NET.consoleRouterOf(h);
    if (r && !r.wrong && r === m.r && T.attached === r) { T.needPrompt = r; termAppend(h, 'putty', puttyGood(T) ? '\n' + m.text : garble('\n' + m.text)); }
  }
  for (const h of NET.W.pcs) { const T = UI.term[h]; if (T.needPrompt) { const r = T.needPrompt; T.needPrompt = null; if (!NET.W.routers[r].sess.pending) termAppend(h, 'putty', puttyGood(T) ? '\n' + NET.prompt(r) : ''); } }
  for (const h of NET.W.pcs) if (UI.term[h].open) paintTerm(h);
}
export function pcCommand(h, line) {
  const W = NET.W, host = W.hosts[h], t = line.trim(); let out = line + '\n';
  if (t) (UI.term[h].cmds = UI.term[h].cmds || []).push(t);
  const [c0, a1] = t.split(/\s+/);
  if (!t) out += '';
  else if (c0.toLowerCase() === 'cls') { UI.term[h].cmd = CMD_PROMPT; paintTerm(h); return; }
  else if (c0.toLowerCase() === 'tracert' && NET.valid6(NET.stripZone(a1))) { out = NET.hostTrace6(h, a1).replace(/^C:\\Users\\lab> /, '') + '\n'; markStep(4); }
  else if (c0.toLowerCase() === 'tracert') { out = NET.hostTrace(h, a1 || '').replace(/^C:\\Users\\lab> /, '') + '\n'; if (a1 && W.pcs.some(o => o !== h && W.hosts[o].ip === a1)) markStep(4); }
  else if (c0.toLowerCase() === 'arp') { out += /^-[ag]$/i.test(a1 || '') ? NET.hostArp(h) + '\n' : '\nMuestra y modifica las tablas de traducción de direcciones IP a físicas usadas\npor el protocolo de resolución de direcciones (ARP).\n\n  ARP -a     Muestra las entradas ARP actuales.\n\n% NETLAB: solo se simula «arp -a».\n'; }
  else if (c0.toLowerCase() === 'ipconfig') {
    markStep(2);
    const dup = NET.hostDup(h), v = host.v6, lc = x => NET.fmt6(NET.parse6(x), false);
    const ef = NET.effV6(h), f = x => NET.fmt6(x, false);
    const v6 = NET.hostLinkUp(h) ? (ef.addr != null ? `   Dirección IPv6 . . . . . . . . . . . . . . : ${f(ef.addr)}\n` : '') + `   Vínculo: dirección IPv6 local. . . . . . . : ${f(NET.hostLL(h))}%11\n` : '';
    out += `\nConfiguración IP de Windows\n\nAdaptador de Ethernet Ethernet:\n\n` + (NET.hostLinkUp(h) && NET.W.topo === 't2'
      ? v6 + `   Puerta de enlace predeterminada . . . . . : ${ef.gw != null ? f(ef.gw) + (ef.raGw ? '%11' : '') : ''}\n`
      : NET.hostLinkUp(h)
      ? `   Dirección IPv4. . . . . . . . . . . . . . : ${host.ip ? host.ip + (dup ? '(Duplicado)' : '') : '(no configurada)'}\n   Máscara de subred . . . . . . . . . . . . : ${host.len != null ? U.lenToMask(host.len) : ''}\n   Puerta de enlace predeterminada . . . . . : ${host.gw || ''}\n`
      : `   Estado de los medios. . . . . . . . . . . : medios desconectados\n`);
  } else if (c0.toLowerCase() === 'ping' && NET.valid6(NET.stripZone(a1))) {
    const res = NET.hostPing6(h, a1), e = E(), P = W.progress, same = (x, y) => !!x && !!y && NET.parse6(x) === NET.parse6(y);
    out = res.text.replace(/^C:\\Users\\lab> /, '') + '\n';
    const v = host.v6 || {}, other = W.pcs.find(o => o !== h && W.hosts[o].v6 && same(W.hosts[o].v6.addr, a1));
    if (same(a1, v.gw) && res.ok && e[h] && same(v.gw, e[h].gw)) P['gw' + h] = true;
    if (v.addr && NET.sameNet6(NET.parse6(a1), NET.parse6(v.addr), v.len)) markStep(3);
    if (other && same(W.hosts[other].v6.addr, e[other].ip)) { if (!res.ok && NET.ROUTERS.every(r => NET.learned6(r) === 0)) P.remoteFail = true; if (res.ok) { P.e2e = true; (P.pairs = P.pairs || {})[h + other] = true; } markStep(6); }
    if (res.trace) Scene.playTrace(res.trace.ev);
    termAppend(h, 'cmd', out + '\n' + CMD_PROMPT); afterAction(); return;
  } else if (c0.toLowerCase() === 'ping') {
    const res = NET.hostPing(h, a1 || '');
    out = res.text.replace(/^C:\\Users\\lab> /, '') + '\n';
    const e = E(), P = W.progress, other = W.pcs.find(o => o !== h && W.hosts[o].ip === a1) || W.pcs.find(o => o !== h);
    if (a1 === host.gw && res.ok && host.gw === e[h].gw) P['gw' + h] = true;
    if (res.ok && a1 === W.hosts[other].ip && W.hosts[other].ip === e[other].ip) (P.pairs = P.pairs || {})[h + other] = true;
    if (host.ip && host.len && a1 && U.validIp(a1) && U.sameNet(a1, host.ip, host.len)) markStep(3);
    if (a1 === W.hosts[other].ip && W.hosts[other].ip === e[other].ip) {
      if (!res.ok && NET.ROUTERS.every(r => NET.learnedCount(r) === 0)) P.remoteFail = true;
      if (res.ok) P.e2e = true;
    }
    if (res.trace) Scene.playTrace(res.trace.ev);
    termAppend(h, 'cmd', out + '\n' + CMD_PROMPT);
    if (a1 === W.hosts[other].ip) { markStep(6); brCheckDone(res.ok > 0); }
    afterAction(); return;
  } else out += `"${c0}" no se reconoce como un comando interno o externo,\nprograma o archivo por lotes ejecutable.\n`;
  termAppend(h, 'cmd', out + '\n' + CMD_PROMPT);
  afterAction();
}
// Export: every command typed in each terminal session (Windows CMD + IOS/PuTTY), as Markdown text.
export function terminalsExport() {
  const W = NET.W;
  const lines = ['# Terminales — NETLAB · La Jaula', '', `- Simulación a t = ${W.time} s`, ''];
  let hosts = 0;
  for (const h of W.pcs) {
    const T = UI.term[h] || {}, cmds = T.cmds || [];
    if (!cmds.length) continue;
    hosts++;
    const host = W.hosts[h];
    lines.push(`## ${PCN(h)}`, '', `Puerto serial: ${host.com} · tarjeta en la toma ${host.jack}`, '');
    if (T.cmd) lines.push('### Símbolo del sistema', '', '```', T.cmd, '```', '');
    if (T.open) lines.push('### Consola IOS (PuTTY)', '', '```', T.putty || '', '```', '');
    lines.push('### Comandos ejecutados', '', ...cmds.map(c => `- \`${c}\``), '');
  }
  if (!hosts) lines.push('_Ninguna terminal ha ejecutado comandos todavía._');
  return lines.join('\n') + '\n';
}
