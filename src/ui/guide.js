import * as NET from '../engine/index.js';
import { renderBroken, renderBrokenLive } from './broken.js';
import { UI } from './state.js';
import { E, routerOk, routingTask, taskDone, tasks, topo } from './tasks.js';
import { $, PCN, esc } from './util.js';

// ------------------------------------------------------------------ Guía tab
export function planRows() {
  const e = E();
  if (e.topo === 't2') return [
    ['R1', 'G0/0', '2001:ABCD:1435:A1::Y', '/64', e.R1['G0/0'][0]],
    ['R1', 'G0/1', '2002:ABCD:1435:B1::Y', '/64', e.R1['G0/1'][0]],
    ['R2', 'G0/0', '2001:ABCD:1435:A1::Y+1', '/64', e.R2['G0/0'][0]],
    ['R2', 'G0/1', '2002:ABCD:1435:C1::1', '/64', e.R2['G0/1'][0]],
    ['R3', 'G0/0', '2002:ABCD:1435:B1::Y+1', '/64', e.R3['G0/0'][0]],
    ['R3', 'G0/1', '2002:ABCD:1435:D1::1', '/64', e.R3['G0/1'][0]],
    ['PC-1', 'NIC', '2002:ABCD:1435:C1::YX', '/64', e.PC1.ip, '2002:ABCD:1435:C1::1'],
    ['PC-2', 'NIC', '2002:ABCD:1435:D1::YX', '/64', e.PC2.ip, '2002:ABCD:1435:D1::1'],
  ];
  if (e.topo === 't3') return [
    ['R1', 'G0/0', '192.168.10.1', '255.255.255.0', e.R1['G0/0'][0]],
    ['R1', 'G0/1', '192.168.30.X+1', '255.255.255.0', e.R1['G0/1'][0]],
    ['R2', 'G0/0', '192.168.30.YX', '255.255.255.0', e.R2['G0/0'][0]],
    ['R2', 'G0/1', '192.168.40.YX', '255.255.255.0', e.R2['G0/1'][0]],
    ['R2', 'G0/2', '192.168.60.1', '255.255.255.0', e.R2['G0/2'][0]],
    ['R3', 'G0/0', '192.168.40.X+1', '255.255.255.0', e.R3['G0/0'][0]],
    ['R3', 'G0/1', '192.168.50.1', '255.255.255.0', e.R3['G0/1'][0]],
    ['PC-0', 'NIC', '192.168.10.X+Y', '255.255.255.0', e.PC0.ip, '192.168.10.1'],
    ['PC-1', 'NIC', '192.168.60.X+Y', '255.255.255.0', e.PC1.ip, '192.168.60.1'],
    ['PC-2', 'NIC', '192.168.50.X+Y', '255.255.255.0', e.PC2.ip, '192.168.50.1'],
  ];
  return [
    ['R1', 'G0/0', '192.168.10.Y', '255.255.255.0', e.R1['G0/0'][0]],
    ['R1', 'G0/1', '192.168.20.Y', '255.255.255.0', e.R1['G0/1'][0]],
    ['R2', 'G0/0', '192.168.10.Y+1', '255.255.255.0', e.R2['G0/0'][0]],
    ['R2', 'G0/1', '192.168.30.1', '255.255.255.0', e.R2['G0/1'][0]],
    ['R2', 'Loopback 2', '172.16.X.Y', '255.255.0.0', e.R2['Loopback2'][0]],
    ['R3', 'G0/0', '192.168.20.Y+1', '255.255.255.0', e.R3['G0/0'][0]],
    ['R3', 'G0/1', '192.168.40.1', '255.255.255.0', e.R3['G0/1'][0]],
    ['R3', 'Loopback 3', '172.17.X.Y', '255.255.0.0', e.R3['Loopback3'][0]],
    ['PC-1', 'NIC', '192.168.30.YX', '255.255.255.0', e.PC1.ip, '192.168.30.1'],
    ['PC-2', 'NIC', '192.168.40.YX', '255.255.255.0', e.PC2.ip, '192.168.40.1'],
  ];
}
// The three topologies of the hoja de ruta and the activities of each one.
export const TOPOS = [
  { id: 't1', name: 'Topología 1', sub: 'IPv4 · PC-1 y PC-2', acts: [['rip', '6.1 RIPv1'], ['ospf', '6.2 OSPF']] },
  { id: 't2', name: 'Topología 2', sub: 'Solo IPv6', acts: [['ripng', '6.3 RIPng'], ['ospf3', '6.4 OSPFv3']] },
  { id: 't3', name: 'Topología 3', sub: 'BGP · 3 sistemas autónomos, 3 PCs', acts: [['bgp', '6.5 BGP']] },
];
// an IPv6 answer is right in any valid notation (upper/lower case, with or without "::")
export const planOk1 = (v, want) => { v = (v || '').trim(); if (NET.valid6(want)) { const a = NET.parse6(v.replace(/\/64$/, '')); return a != null && a === NET.parse6(want); } return v === want; };
export function modeSwitch() {
  return `<div class="seg" role="group" aria-label="Modo"><button class="btn small ${UI.mode === 'guided' ? 'on' : ''}" data-mode="guided">Montaje guiado</button><button class="btn small ${UI.mode === 'broken' ? 'on' : ''}" data-mode="broken">Jaula rota (reto)</button></div>`;
}
export function renderGuia() {
  if (UI.mode === 'broken') return renderBroken();
  const e = E();
  const rows = planRows();
  $('#pane-guia').innerHTML = `${modeSwitch()}
  <div class="sect"><span class="eyebrow">Hoja del laboratorio</span><h2>Antes de ir a la jaula: practica el montaje completo</h2>
    <p class="note">${e.topo === 't2'
      ? 'Construye la Topología 2: la misma cadena PC-1 – R2 – R1 – R3 – PC-2, pero solo con IPv6 (sin loopbacks). Configúrala por consola con RIPng u OSPFv3 y haz que PC-1 llegue a PC-2.'
      : e.topo === 't3'
      ? 'Construye la Topología 3: tres sistemas autónomos (R1 = AS 100, R2 = AS 200, R3 = AS 300), cada uno con su PC. Configúralos por consola con BGP y haz que los tres PCs se alcancen.'
      : 'Construye la Topología 1, configúrala por consola y haz que PC-1 llegue a PC-2.'} Los errores que cometas aquí se comportan como en el laboratorio real.</p></div>
  <div class="sect"><div class="row">
      <label class="note" for="inX" title="El número de tu sección del curso">Sección (X)</label><input type="number" id="inX" min="1" max="9" value="${UI.X}" style="width:58px">
      <label class="note" for="inY" title="El número de tu grupo de laboratorio">Grupo (Y)</label><input type="number" id="inY" min="1" max="30" value="${UI.Y}" style="width:64px">
      <button class="btn small" id="applyXY">Aplicar (reinicia la jaula)</button></div>
    ${e.valid ? '' : `<span class="err-text">Con sección ${UI.X} y grupo ${UI.Y}, «YX» = ${e.YX} no es un octeto válido. Consulta al asistente.</span>`}
    <div class="topo-pick" id="topoPick"><span class="eyebrow">1 · Elige la topología</span>
      <div class="topo-cards">${TOPOS.map(t => `<button class="topo-card ${e.topo === t.id ? 'on' : ''}" data-topo="${t.id}" aria-pressed="${e.topo === t.id}"><b>${t.name}</b><span>${t.sub}</span><span class="note">${t.acts.map(a => a[1]).join(' · ')}</span></button>`).join('')}</div>
      <span class="eyebrow">2 · Elige la actividad</span>
      <div class="seg">${TOPOS.find(t => t.id === e.topo).acts.map(([k, l]) => `<button class="btn small ${UI.act === k ? 'on' : ''}" data-act="${k}">${l}</button>`).join('')}</div>
      <p class="note">Cambiar de topología reinicia la jaula (otro cableado y otras direcciones). Cambiar de actividad dentro de la misma topología conserva tu trabajo.</p></div>
    <dl class="note" style="margin:0;display:grid;grid-template-columns:auto 1fr;gap:2px 12px">
      <dt>Routers asignados</dt><dd style="margin:0" class="mono">R1, R2, R3 (rack de routers, 2.º desde la izquierda)</dd>
      ${NET.W.pcs.map(h => `<dt>${PCN(h)} · puesto ${NET.W.hosts[h].station}</dt><dd style="margin:0" class="mono">toma ${NET.W.hosts[h].jack} del patch panel · ${NET.W.hosts[h].com}</dd>`).join('')}</dl>
    ${e.topo === 't3' ? '<p class="note">La toma y el COM de PC-0 (D05, COM5) son una suposición: las guías no los indican. Confírmalos con el monitor del laboratorio.</p>' : ''}
  </div>
  <div class="sect"><span class="eyebrow">Tabla de direccionamiento · Topología ${e.topo === 't3' ? 3 : e.topo === 't2' ? '2 (IPv6)' : 1}</span>
    <div class="tblwrap"><table><thead><tr><th>Equipo · interfaz</th><th>Fórmula</th><th>Tu dirección</th><th>${e.topo === 't2' ? 'Prefijo' : 'Máscara'}</th></tr></thead><tbody>
    ${rows.map((r, i) => { const v = UI.planInputs[i] ?? ''; const cls = UI.planChecked ? (planOk1(v, r[4]) ? 'good' : 'bad') : ''; return `<tr><td class="mono">${r[0]} ${r[1].replace('Loopback ', 'Lo')}</td><td class="mono">${r[2]}</td><td><input type="text" class="mono ${cls}" ${e.topo === 't2' ? 'style="min-width:230px"' : ''} id="plan${i}" data-plan="${i}" value="${esc(v)}" spellcheck="false" aria-label="Dirección de ${r[0]} ${r[1]}"></td><td class="mono">${r[3]}</td></tr>`; }).join('')}
    </tbody></table></div>
    <div class="row"><button class="btn small" id="checkPlan">Comprobar tabla</button><span id="planMsg" class="${UI.planOk ? 'ok-text' : 'note'}">${UI.planOk ? 'Tabla correcta. Usa estas direcciones en la jaula.' : UI.planChecked ? 'Hay direcciones por corregir (borde rojo).' : `Las puertas de enlace son ${rows.filter(r => r[5]).map(r => r[5]).join(', ')}.`}</span></div>
  </div>
  <div class="sect"><div class="row" style="justify-content:space-between"><span class="eyebrow">Pasos</span><span class="mono note" id="taskCount"></span></div>
    <div class="progress"><i id="taskBar" style="width:0"></i></div><ol class="tasks" id="tasks"></ol></div>
  <details><summary>Qué simula este prototipo y qué no</summary><div>
    <p class="note">Simula: cableado RJ-45 / consola, estado de las interfaces, un subconjunto de la línea de comandos de IOS, RIPv1/v2, OSPF de un área con DR/BDR, ARP e ICMP.</p>
    <p class="note">Simplificaciones: RIP usa rondas sincronizadas de 30 s y una ruta que deja de anunciarse se invalida en la ronda siguiente; las fases de OSPF avanzan una por paso; el cable de consola va directo del PC al router. En el diagrama oficial hay un switch 2960 entre cada router y su PC; aquí la LAN del router llega directo a la toma del PC (para el enrutamiento es equivalente: el switch solo extiende la LAN). No se modelan VLAN. La distribución exacta de la jaula real puede variar.</p></div></details>`;
  renderTasks();
}
export function renderTasks() {
  if (UI.mode === 'broken') return renderBrokenLive();
  const el = $('#tasks'); if (!el) return;
  const TASKS = tasks();
  TASKS[6] = { id: 'routing', ...routingTask() };
  const done = TASKS.filter(t => taskDone(t.id)).length, cur = TASKS.find(t => !taskDone(t.id));
  if (UI.hintTask !== (cur && cur.id)) { UI.hintTask = cur && cur.id; UI.hint = 0; }
  $('#taskCount').textContent = `${done}/${TASKS.length}`;
  $('#taskBar').style.width = (done / TASKS.length * 100) + '%';
  el.innerHTML = TASKS.map((t, i) => {
    const d = taskDone(t.id), isCur = cur && cur.id === t.id;
    let extra = '';
    if (t.id === 'ifaces' && !d) extra = `<div class="row" style="margin-top:6px">${NET.ROUTERS.map(r => `<span class="chip ${routerOk(r) ? 'ok' : ''}">${r} ${routerOk(r) ? '✓' : '…'}</span>`).join('')}</div>`;
    if (t.id === 'cabling' && !d) { const n = E().cabling.filter(([a, ap, b, bp]) => { const c = NET.cableAt(a, ap); if (!c || c.type !== 'utp') return false; const o = NET.otherEnd(c, a, ap); return o.dev === b && o.port === bp; }).length; extra = `<div class="note" style="margin-top:4px">${n} de ${E().cabling.length} enlaces como pide la topología.</div>`; }
    if (isCur) {
      if (UI.hint > 0) extra += `<div class="hint">${t.hints.slice(0, UI.hint).map(h => `<span>${h}</span>`).join('')}</div>`;
      if (UI.hint < t.hints.length) extra += `<div style="margin-top:6px"><button class="btn small" id="hintBtn">Pedir pista (${UI.hint}/${t.hints.length})</button></div>`;
    }
    return `<li class="task ${d ? 'done' : ''} ${isCur ? 'current' : ''}"><span class="ck">${d ? '✓' : i + 1}</span><div><div class="tt">${t.t}</div>${extra}</div></li>`;
  }).join('') + (done === TASKS.length ? `<li class="task done"><span class="ck">★</span><div class="tt" style="color:var(--ok)">Laboratorio completo. Prueba la otra actividad, o desconecta un cable y observa qué pasa.</div></li>` : '');
}
