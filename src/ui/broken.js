import * as NET from '../engine/index.js';
import { Scene } from '../scene/index.js';
import { renderAll, setTab, toast } from './app.js';
import { modeSwitch, renderGuia } from './guide.js';
import { UI, freshTerms } from './state.js';
import { E } from './tasks.js';
import { $, PCN, U, esc } from './util.js';

// ------------------------------------------------------------------ Jaula rota (reto de diagnóstico)
// Orden de verificación de la Referencia rápida (sección 12).
export const VSTEPS = [
  { k: 1, t: 'Interfaces', cmd: 'show ip interface brief' },
  { k: 2, t: 'Direcciones', cmd: 'ipconfig · show running-config' },
  { k: 3, t: 'Conectividad local', cmd: 'ping al gateway / al vecino' },
  { k: 4, t: 'Tabla de enrutamiento', cmd: 'show ip route' },
  { k: 5, t: 'Protocolo', cmd: 'show ip protocols · show ip ospf neighbor · debug ip rip' },
  { k: 6, t: 'Extremo a extremo', cmd: 'ping PC-1 → PC-2' },
];
export const DEVS = ['R1', 'R2', 'R3', NET.SW, 'PC1', 'PC2'];
export function startBroken(proto, n, seed) {
  if (UI.act === 'bgp') UI.act = 'rip';            // the challenge uses Topología 1
  NET.init(UI.X, UI.Y); freshTerms(); if (!NET.W.pcs.includes(UI.pc)) UI.pc = 'PC1';
  const C = NET.buildBroken(proto, n, seed);
  UI.br = { proto, n, seed, steps: {}, seq: 0, reports: [], hints: 0, t0: Date.now(), done: null, sel: { dev: '', cause: '' } };
  UI.pending = null; UI.selCable = null; UI.dij = {};
  if (Scene) Scene.rebuildCables();
  renderAll();
  return C;
}
export const brCode = b => `${b.proto.toUpperCase()}-${b.n}-${b.seed}`;
export function parseCode(s) { const m = String(s).trim().toUpperCase().match(/^(RIP|OSPF)-([1-3])-(\d{1,6})$/); return m ? { proto: m[1].toLowerCase(), n: +m[2], seed: +m[3] } : null; }
export function markStep(k) { const B = UI.br; if (UI.mode !== 'broken' || !B || B.done || B.steps[k]) return; B.steps[k] = ++B.seq; }
export const pre = (tok, word, min = 2) => !!tok && tok.length >= Math.min(min, word.length) && word.startsWith(tok);
export function classifyIos(line, out) {
  if (/% (Invalid|Ambiguous|Incomplete)/.test(out)) return;
  let t = line.trim().toLowerCase().split(/\s+/); if (t[0] === 'do') t = t.slice(1);
  const [a, b, c] = t;
  if (pre(a, 'show')) {
    if (b === 'ip') { if (pre(c, 'interface')) markStep(1); else if (pre(c, 'route', 1)) markStep(4); else if (pre(c, 'protocols') || pre(c, 'ospf') || pre(c, 'rip', 1)) markStep(5); }
    else if (pre(b, 'interfaces', 3)) markStep(1);
    else if (pre(b, 'running-config', 2) || pre(b, 'startup-config', 3)) markStep(2);
    else if (pre(b, 'protocols', 3)) markStep(5);
  } else if (pre(a, 'ping')) markStep(3);
  else if (pre(a, 'debug', 3)) markStep(5);
}
export function orderFollowed() { const B = UI.br; const ks = Object.entries(B.steps).sort((x, y) => x[1] - y[1]).map(x => +x[0]); return ks.every((k, i) => i === 0 || k >= ks[i - 1]); }
export function faultWhere(f) {
  const PC = PCN;
  switch (f.kind) {
    case 'shut': case 'port': case 'ifip': return `${f.r} ${f.ifn}`;
    case 'jack': return `LAN de ${PCN(f.h)}: ${NET.SW} → toma ${f.wrong}`;
    case 'vlan': return `${PCN(f.h)} en ${NET.SW} ${f.wrong}`;
    case 'pc': return PC(f.h);
    case 'net': case 'wild': return `${f.r} (${f.ifn.replace('Loopback', 'Lo')})`;
    default: return f.r;
  }
}
export function faultExplain(f) {
  const e = E(), P = UI.br.proto === 'rip' ? 'RIP' : 'OSPF', W = NET.W;
  const ipOf = () => e[f.r][f.ifn][0];
  switch (f.kind) {
    case 'shut': return `${f.r} ${f.ifn} estaba «administratively down»: el grupo anterior guardó la configuración con <span class="mono">shutdown</span>. Se ve en la columna Status de <span class="mono">show ip interface brief</span>. Solución: <span class="mono">interface ${f.ifn}</span> → <span class="mono">no shutdown</span>.`;
    case 'port': return `El cable que debía llegar a ${f.r} ${f.ifn} estaba conectado en ${f.r} ${f.wrong}. La dirección IP está configurada en ${f.ifn}, que queda down/down, y ${f.wrong} está apagada y sin IP. El nombre de la interfaz de la tabla importa tanto como el router.`;
    case 'jack': return `El cable que sale del switch hacia ${PCN(f.h)} estaba en la toma ${f.wrong} y no en ${f.jack}. ${f.r} ${f.ifn} sigue up/up (está conectada al switch) y el LED de ese puerto del switch también se enciende, porque en ${f.wrong} hay un PC de otro puesto. Pero ${PCN(f.h)} muestra «medios desconectados». Un LED verde no prueba que el otro extremo sea el correcto.`;
    case 'vlan': { const v = NET.vlanOf(f.right), w = NET.vlanOf(f.wrong); return `${PCN(f.h)} estaba conectado en ${NET.SW} ${f.wrong}, que es del grupo VLAN ${w}, mientras ${f.r} ${f.ifn} está en el grupo VLAN ${v} (${NET.vlanRange(v)}). Todos los LED están verdes y Windows dice «conectada», pero el switch no pasa tramas entre VLAN distintas: el ARP de ${PCN(f.h)} por su puerta de enlace nunca llega al router. <span class="mono">arp -a</span> en el PC no muestra la MAC de la puerta de enlace. Solución: conectar el PC en un puerto del mismo grupo que su router. (Que el switch venga separado en grupos es un supuesto de la simulación: confirma con el monitor cómo está el switch del laboratorio.)`; }
    case 'ifip': return f.variant === 'gw'
      ? `${f.r} ${f.ifn} tenía ${f.bad} en lugar de ${ipOf()}. El PC usa ${ipOf()} como puerta de enlace, nadie responde a su ARP y Windows contesta «Host de destino inaccesible» desde su propia IP.`
      : `${f.r} ${f.ifn} tenía ${f.bad} (faltó un 0) en lugar de ${ipOf()}. Los dos extremos del enlace quedan en subredes distintas: ${UI.br.proto === 'rip' ? 'ninguna sentencia network de RIP cubre esa interfaz, así que no envía ni acepta actualizaciones por ella' : 'ninguna sentencia network cubre esa IP y no se forma la vecindad OSPF'}.`;
    case 'pc': {
      const x = e[f.h], who = PCN(f.h);
      if (f.variant === 'gw') return `${who} tenía como puerta de enlace ${f.bad.gw} en lugar de ${x.gw}. Está en su misma red, así que Windows hace ARP por ${f.bad.gw}, pero ningún equipo tiene esa dirección: nadie responde y Windows contesta «Host de destino inaccesible» desde su propia IP. El ping a la puerta de enlace correcta (${x.gw}) sí funciona, y esa es la pista.`;
      if (f.variant === 'nogw') return `${who} no tenía puerta de enlace. Llega a su propia LAN (el ping a ${x.gw} funciona), pero para cualquier destino fuera de ${U.netStr(x.ip, x.len)}/${x.len} Windows no sabe a quién entregar el paquete y responde «PING: error en la transmisión. Error general.»`;
      return `${who} tenía la IP ${f.bad.ip} (faltó un dígito) en lugar de ${x.ip}. Queda en otra subred que su puerta de enlace ${x.gw}: Windows igual le hace ARP, pero el router ignora un ARP cuyo remitente no está en la subred de su interfaz, así que nadie responde. (Ojo: una máscara mal puesta, como /16, no siempre rompe el ping con routers Cisco, porque contestan con <i>proxy ARP</i>.)`;
    }
    case 'net': { const [ip, len] = e[f.r][f.ifn]; return `En ${f.r} faltaba <span class="mono">${UI.br.proto === 'rip' ? 'network ' + U.majorOf(ip) : `network ${U.netStr(ip, len)} ${U.wildOf(len)} area 0`}</span>: ${f.ifn.replace('Loopback', 'la loopback ')} no participaba en ${P}${f.ifn.startsWith('G') && f.r === 'R1' ? ', así que R1 no intercambiaba información por ese enlace' : ` y la red ${U.netStr(ip, len)}/${len} no se anunciaba`}. Se ve en «Routing for Networks» de <span class="mono">show ip protocols</span>.`; }
    case 'ver': return `${f.r} tenía <span class="mono">version 2</span>: envía RIPv2 y solo acepta RIPv2, mientras los otros routers tienen <span class="mono">version 1</span> y solo aceptan RIPv1. Ninguno acepta lo que manda el otro. <span class="mono">debug ip rip</span> muestra «ignored v1 packet … (illegal version)».`;
    case 'wild': { const [ip, len] = e[f.r][f.ifn]; return `En ${f.r} estaba <span class="mono">network ${U.netStr(ip, len)} ${U.lenToMask(len)} area 0</span>: se escribió la máscara donde va la wildcard. IOS la toma como wildcard y la guarda como <span class="mono">network 0.0.0.0 ${U.lenToMask(len)}</span>; solo coincidirían direcciones terminadas en .0, así que ${f.ifn} no entra a OSPF.`; }
    case 'area': return `${f.r} tenía todas sus sentencias network en <span class="mono">area 1</span>. El área viaja en cada Hello: si no coincide con la del vecino, no se forma la vecindad y ${f.r} no aparece en <span class="mono">show ip ospf neighbor</span> de sus vecinos.`;
  }
}
export function brHints() {
  const st = NET.challengeStatus() || [], L = [];
  const byStep = [...st].sort((a, b) => a.step - b.step || a.i - b.i);
  for (const f of byStep) {
    const s = VSTEPS[f.step - 1];
    L.push(`Paso ${s.k} del orden de verificación (${s.t}): <span class="mono">${s.cmd}</span>${f.kind === 'pc' ? ' y la ventana de configuración IP de los PCs' : f.kind === 'jack' || f.kind === 'port' || f.kind === 'vlan' ? ' y mira los cables en la jaula (también los del switch)' : ''}.`);
    L.push(`Revisa ${f.kind === 'pc' ? PCN(f.h) : f.r}${f.ifn ? ' ' + f.ifn : ''}.`);
  }
  return L;
}
export function renderBroken() {
  const B = UI.br;
  let h = `${modeSwitch()}
  <div class="sect"><span class="eyebrow">Reto de diagnóstico</span><h2>La jaula rota: encuentra lo que dejó mal el grupo anterior</h2>
    <p class="note">La Topología 1 ya está cableada y configurada, pero tiene fallas tomadas de la tabla de errores frecuentes de la Referencia rápida. Diagnostica con el orden de verificación, reporta cada falla y corrígela.</p></div>`;
  h += `<div class="sect"><div class="row">
      <label class="note" for="inX" title="El número de tu sección del curso">Sección (X)</label><input type="number" id="inX" min="1" max="9" value="${UI.X}" style="width:58px">
      <label class="note" for="inY" title="El número de tu grupo de laboratorio">Grupo (Y)</label><input type="number" id="inY" min="1" max="30" value="${UI.Y}" style="width:64px"></div>
    <div class="row"><span class="note">Protocolo:</span><div class="seg"><button class="btn small ${UI.brProto === 'rip' ? 'on' : ''}" data-brp="rip">RIPv1</button><button class="btn small ${UI.brProto === 'ospf' ? 'on' : ''}" data-brp="ospf">OSPF</button></div>
      <span class="note">Fallas:</span><div class="seg">${[1, 2, 3].map(n => `<button class="btn small ${UI.brN === n ? 'on' : ''}" data-brn="${n}">${n}</button>`).join('')}</div></div>
    <div class="row"><button class="btn primary small" id="brNew">Generar jaula rota</button><span class="note">o usa un código:</span><input type="text" class="mono" id="brCodeIn" placeholder="RIP-2-4821" style="width:120px" spellcheck="false"><button class="btn small" id="brLoad">Cargar</button></div>
    <span id="brMsg" class="err-text"></span>
    <p class="note">Con el mismo código (y la misma X y Y), todo el curso recibe las mismas fallas.</p></div>`;
  if (B) {
    h += `<div class="sect"><div class="row" style="justify-content:space-between"><span class="eyebrow">Nota del grupo anterior</span><span class="chip info mono">código ${brCode(B)}</span></div>
      <blockquote style="margin:0;padding:10px 12px;border-left:3px solid var(--warn);background:var(--warn-soft);border-radius:0 6px 6px 0;font-size:12.5px">«Dejamos montada la Topología 1 con ${B.proto === 'rip' ? 'RIPv1' : 'OSPF (área 0)'}, todo guardado con <span class="mono">copy run start</span>. Algo no quedó bien y nos tocó irnos. Perdón.»</blockquote>
      <p class="note"><b>Entrega:</b> ping de PC-1 a PC-2 con éxito y todas las redes de la topología (incluidas las loopbacks) en <span class="mono">show ip route</span> de R1, R2 y R3. Hay <b>${B.n}</b> falla(s). El cable de consola está en R1; PuTTY necesita el COM correcto.</p></div>
      <div id="brLive"></div>`;
  }
  $('#pane-guia').innerHTML = h;
  renderBrokenLive();
}
export function renderBrokenLive() {
  // called on every clock tick: refresh only the status block so open dropdowns are not reset
  const el = $('#brStat'), B = UI.br; if (!el || !B || B.done) return renderBrokenFull();
  el.innerHTML = brStatusHtml();
}
export function brStatusHtml() {
  const B = UI.br, st = NET.challengeStatus(), fixed = st.filter(f => f.fixed).length, rep = st.filter(f => f.reported).length;
  const secs = Math.round(((B.done ? B.done.at : Date.now()) - B.t0) / 1000);
  let h = `<div class="sect"><div class="row" style="justify-content:space-between"><span class="eyebrow">Orden de verificación</span><span class="note mono">${Math.floor(secs / 60)} min ${secs % 60} s · t sim = ${NET.W.time - NET.W.challenge.startedAt} s</span></div>
    <ol class="tasks">${VSTEPS.map(s => { const d = B.steps[s.k]; return `<li class="task ${d ? 'done' : ''}"><span class="ck">${d ? '✓' : s.k}</span><div><div class="tt">${s.t}${d ? ` <span class="note mono">(${d}º en hacerse)</span>` : ''}</div><div class="note mono">${s.cmd}</div></div></li>`; }).join('')}</ol>
    <p class="note">${Object.keys(B.steps).length > 1 ? (orderFollowed() ? '<span class="ok-text">Vas en orden.</span> ' : '<span style="color:var(--warn)">Saltaste pasos: la Referencia rápida pide no avanzar hasta que el anterior esté correcto.</span> ') : ''}Los pasos se marcan solos cuando usas esos comandos en PuTTY o en el Símbolo del sistema.</p></div>`;
  h += `<div class="sect"><div class="row" style="justify-content:space-between"><span class="eyebrow">Fallas</span><span class="mono note">reportadas ${rep}/${st.length} · corregidas ${fixed}/${st.length}</span></div>
    <div class="progress"><i style="width:${fixed / st.length * 100}%"></i></div>
    <div class="row">${st.map((f, i) => `<span class="chip ${f.reported ? 'ok' : ''}">Falla ${i + 1}: ${f.reported ? esc(NET.CAUSES[f.cause].split(':')[0]) + ' · ' + esc(faultWhere(f)) : 'sin identificar'}</span>`).join('')}</div></div>`;
  return h;
}
export function renderBrokenFull() {
  const el = $('#brLive'), B = UI.br; if (!el || !B) return;
  const st = NET.challengeStatus(), secs = Math.round(((B.done ? B.done.at : Date.now()) - B.t0) / 1000);
  let h = `<div id="brStat" class="sect">${B.done ? '' : brStatusHtml()}</div>`;
  if (!B.done) {
    h += `<div class="putty" style="grid-template-columns:auto minmax(0,1fr)"><span class="eyebrow" style="grid-column:1/-1">Reportar una falla</span>
      <label for="repDev">Equipo</label><select id="repDev"><option value="">— elige —</option>${DEVS.map(d => `<option value="${d}" ${B.sel.dev === d ? 'selected' : ''}>${PCN(d)}</option>`).join('')}</select>
      <label for="repCause">Causa</label><select id="repCause"><option value="">— elige —</option>${Object.entries(NET.CAUSES).map(([k, v]) => `<option value="${k}" ${B.sel.cause === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
      <span></span><div class="row"><button class="btn primary small" id="repBtn">Reportar</button><span id="repMsg" class="note">${B.lastMsg || ''}</span></div></div>`;
    const hints = brHints();
    h += `<div class="sect">${B.hints ? `<div class="hint">${hints.slice(0, B.hints).map(x => `<span>${x}</span>`).join('')}</div>` : ''}
      ${B.hints < hints.length ? `<div><button class="btn small" id="brHint">Pedir pista (${B.hints}/${hints.length}) · resta puntos</button></div>` : ''}</div>`;
  } else {
    const wrong = B.reports.filter(r => !r.ok).length, unrep = st.filter(f => !f.reported).length;
    const score = Math.max(0, 100 - 8 * wrong - 6 * B.hints - 15 * unrep);
    h += `<div class="sect" style="border:1px solid var(--ok);border-radius:8px;padding:12px;background:var(--ok-soft)"><span class="eyebrow" style="color:var(--ok)">Jaula reparada</span>
      <h2>${score} / 100</h2>
      <p class="note">Tiempo ${Math.floor(secs / 60)} min ${secs % 60} s · reportes errados ${wrong} · pistas ${B.hints} · fallas sin reportar ${unrep} · orden de verificación ${orderFollowed() ? 'respetado' : 'con saltos (no resta puntos, pero en la jaula real te ahorra tiempo seguirlo)'}</p></div>
      <div class="sect"><span class="eyebrow">Para la sustentación: qué pasaba y por qué</span>
      ${st.map((f, i) => `<div class="tblwrap" style="padding:8px 10px;font-size:12.5px"><b>Falla ${i + 1} · ${esc(faultWhere(f))}</b> — ${esc(NET.CAUSES[f.cause])}<div class="note" style="margin-top:4px;color:var(--fg)">${faultExplain(f)}</div></div>`).join('')}
      <div class="row"><button class="btn primary small" id="brNew2">Otra jaula rota</button><button class="btn small" id="brRetry">Repetir este código</button></div></div>`;
  }
  el.innerHTML = h;
}
export function brReport() {
  const B = UI.br, dev = $('#repDev').value, cause = $('#repCause').value;
  B.sel = { dev, cause };
  if (!dev || !cause) { B.lastMsg = '<span class="err-text">Elige el equipo y la causa antes de reportar.</span>'; renderBrokenFull(); return; }
  // a cable fault belongs to both ends of the cable: accept either device
  const ends = x => { if (x.kind === 'jack' || x.kind === 'vlan') return [x.r, x.h, NET.SW]; if (x.kind === 'port') { const l = E().cabling.find(c => (c[0] === x.r && c[1] === x.ifn) || (c[2] === x.r && c[3] === x.ifn)); return [x.dev, l[0] === x.r ? l[2] : l[0]]; } return [x.dev]; };
  const f = NET.W.challenge.faults.find(x => !x.reported && NET.FAULT_KINDS[x.kind].cause === cause && ends(x).includes(dev));
  if (f) { f.reported = true; B.reports.push({ ok: true, dev, cause }); B.lastMsg = `<span class="ok-text">Correcto: ${esc(NET.CAUSES[cause])} en ${PCN(dev)}. Ahora corrígela.</span>`; B.sel = { dev: '', cause: '' }; }
  else { B.reports.push({ ok: false, dev, cause }); B.lastMsg = `<span class="err-text">No hay una falla sin reportar de ese tipo en ${PCN(dev)}. Busca más evidencia antes de reportar.</span>`; }
  renderBrokenFull();
}
export function brCheckDone(pingOk) {
  const B = UI.br; if (UI.mode !== 'broken' || !B || B.done || !pingOk) return;
  const st = NET.challengeStatus();
  // don't switch tabs: the student is reading the ping output that just succeeded
  if (st.every(f => f.fixed)) { B.done = { at: Date.now() }; renderGuia(); toast('Jaula reparada: PC-1 llega a PC-2 y todas las fallas están corregidas. Mira tu puntaje en la pestaña Guía.', 7000); }
}
