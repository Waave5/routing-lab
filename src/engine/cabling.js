import { ospfOnChange } from './ospf.js';
import { purgeDown } from './rip.js';
import { ripngPurge } from './ipv6/ripng.js';
import { PHYS, ROUTERS, SW, SW_PORTS, isLoop, longIf, pcName, vlanOf } from './topology.js';
import { W, emit, log } from './world.js';

// ---------------- Cabling & layer 1 ----------------
export const isRouter = d => !!(W.routers[d]);
export const isSwitch = d => d === SW;
export const cableAt = (dev, port) => W.cables.find(c => (c.a.dev === dev && c.a.port === port) || (c.b.dev === dev && c.b.port === port));
export const otherEnd = (c, dev, port) => (c.a.dev === dev && c.a.port === port) ? c.b : c.a;
export function connectorOf(dev, port) {
  if (dev === 'PATCH' || dev === SW) return 'rj45';
  if (isRouter(dev)) return 'rj45';          // G0/x and CONSOLE are RJ-45 jacks
  if (W.hosts[dev] && port === 'COM') return 'db9';
  return null;
}
// type: 'straight' (directo), 'cross' (cruzado) or 'console'. Both UTP kinds are stored as type 'utp' with their kind.
export const cableName = c => c.type === 'console' ? 'de consola' : c.kind === 'cross' ? 'cruzado' : 'directo';
export function addCable(type, a, b) {
  const kind = type === 'cross' ? 'cross' : type === 'straight' || type === 'utp' ? 'straight' : null; if (kind) type = 'utp';
  if (a.dev === b.dev && a.port === b.port) return { ok: false, msg: 'Los dos extremos son el mismo puerto.' };
  for (const e of [a, b]) if (cableAt(e.dev, e.port)) return { ok: false, msg: `${label(e)} ya tiene un cable. Desconéctalo primero.` };
  const ca = connectorOf(a.dev, a.port), cb = connectorOf(b.dev, b.port);
  if (type === 'utp' && (ca !== 'rj45' || cb !== 'rj45')) return { ok: false, msg: 'Un cable UTP (directo o cruzado) tiene conectores RJ-45 en ambos extremos: no entra en el puerto serial DB-9 del PC.' };
  if (type === 'console') {
    const db = [ca, cb].filter(x => x === 'db9').length, rj = [ca, cb].filter(x => x === 'rj45').length;
    if (db !== 1 || rj !== 1) return { ok: false, msg: 'El cable de consola tiene un extremo RJ-45 (va al router) y otro DB-9 (va al puerto serial del PC).' };
  }
  const c = { id: 'C' + (W.cableSeq++), type, kind, a, b };
  W.cables.push(c);
  log('CABLE', 'info', `Cable ${cableName(c)}: ${label(a)} ↔ ${label(b)}`);
  snapshot(true);
  return { ok: true, cable: c };
}
export function removeCable(id) {
  const c = W.cables.find(x => x.id === id); if (!c) return;
  W.cables = W.cables.filter(x => x.id !== id);
  log('CABLE', 'warn', `Cable retirado: ${label(c.a)} ↔ ${label(c.b)}`);
  snapshot(true);
}
export function label(e) {
  if (e.dev === 'PATCH') return `patch panel ${e.port}`;
  if (isRouter(e.dev)) return `${e.dev} ${e.port === 'CON' ? 'CONSOLE' : e.port}`;
  if (e.dev === SW) return `${SW} ${e.port}`;
  if (W.hosts[e.dev]) return `${pcName(e.dev)} ${e.port}`;
  return e.dev + ' ' + e.port;
}
// ---------------- Layer 2 ----------------
// A cable end leads to: a router G port, the PC behind a patch-panel jack, or a switch port. The switch
// forwards frames between its cabled ports of the same VLAN, so a router port and a PC plugged into the
// same VLAN group share one LAN (one broadcast domain), and different VLANs never see each other.
const endOf = (dev, port) => W.hosts[dev] ? { dev: 'PATCH', port: W.hosts[dev].jack } : { dev, port };
const utpAt = (dev, port) => { const c = cableAt(dev, port); return c && c.type === 'utp' ? c : null; };
// Spanning tree (PVST+, on by default on a 2960): a switch port that just got link spends 15 s in
// listening and 15 s in learning (LED amber, no frames forwarded) before it forwards (LED green).
// A cable between two ports of the same group (VLAN) is a loop in that VLAN: STP blocks one end (the
// higher port). Between two different groups there is no loop in either VLAN (one tree per VLAN):
// both ends forward and the two VLANs become one broadcast domain.
const portNo = p => +p.split('/')[1];
export function stpState(p) {
  if (!farLive(SW, p)) return 'down';
  const o = otherEnd(utpAt(SW, p), SW, p);
  if (o.dev === SW && vlanOf(o.port) === vlanOf(p) && portNo(p) > portNo(o.port)) return 'blocking';
  const t = W.time - ((W.stp || {})[p] ?? W.time);
  return t < 15 ? 'listening' : t < 30 ? 'learning' : 'forwarding';
}
function stpTrack() {
  W.stp = W.stp || {};
  for (const p of SW_PORTS) { if (farLive(SW, p)) { if (W.stp[p] == null) W.stp[p] = W.time; } else delete W.stp[p]; }
}
// A lab left running for a while: every port that has link is already forwarding.
export function stpSettle() { stpTrack(); for (const p of Object.keys(W.stp)) W.stp[p] = Math.min(W.stp[p], W.time - 30); }
// Every endpoint (router G port, PC) on the same LAN as dev/port, whatever their state.
// stp=false ignores spanning tree (the physical picture, for the Red diagram).
export function lanMembers(dev, port, stp = true) {
  const me = endOf(dev, port), c0 = utpAt(me.dev, me.port); if (!c0) return [];
  const out = [], seen = new Set();
  const walk = e => {
    if (e.dev === 'PATCH') { const h = W.patch[e.port]; if (h && h !== dev) out.push({ dev: h, port: 'NIC', via: e.port }); return; }
    if (isRouter(e.dev)) { if (e.port.startsWith('G') && !(e.dev === dev && e.port === port)) out.push({ dev: e.dev, port: e.port }); return; }
    if (e.dev !== SW || seen.has(e.port)) return;
    seen.add(e.port);
    if (stp && stpState(e.port) !== 'forwarding') return;
    for (const q of SW_PORTS) {
      if (seen.has(q) || vlanOf(q) !== vlanOf(e.port)) continue;
      const c = utpAt(SW, q); if (!c || (stp && stpState(q) !== 'forwarding')) continue;
      seen.add(q); walk(otherEnd(c, SW, q));
    }
  };
  walk(otherEnd(c0, me.dev, me.port));
  return out;
}
// The live neighbours on that LAN: what an ARP, a Hello or a routing update actually reaches.
export const ethPeers = (dev, port) => lanMembers(dev, port).filter(p => !isRouter(p.dev) || !W.routers[p.dev].running.ifaces[p.port].shut);
export const routerPeers = (r, ifn) => ethPeers(r, ifn).filter(p => isRouter(p.dev));
// The single neighbour of a point-to-point link (first live one on a LAN).
export const ethPeer = (r, ifn) => ethPeers(r, ifn)[0] || null;
export const hostPeers = h => ethPeers(h, 'NIC');
export const hostPeer = h => hostPeers(h).find(p => isRouter(p.dev)) || null;
// Does the far end of this cable give link (LED on)? A switch port, a PC's NIC and a router port that is not shut do.
function farLive(dev, port) {
  const c = utpAt(dev, port); if (!c) return false;
  const o = otherEnd(c, dev, port);
  if (o.dev === 'PATCH') return !!W.patch[o.port];
  if (o.dev === SW) return true;
  if (isRouter(o.dev)) return o.port.startsWith('G') && !W.routers[o.dev].running.ifaces[o.port].shut;
  return false;
}
// The cables a frame crosses between two endpoints of the same LAN, in order (for the animation).
export function l2Path(dev, port, toDev, toPort) {
  const s = endOf(dev, port), t = endOf(toDev, toPort), seen = new Set();
  const go = e => {
    const c = utpAt(e.dev, e.port); if (!c) return null;
    const o = otherEnd(c, e.dev, e.port), step = { id: c.id, fwd: c.a.dev === e.dev && c.a.port === e.port };
    if (o.dev === t.dev && o.port === t.port) return [step];
    if (o.dev !== SW || seen.has(o.port)) return null;
    seen.add(o.port);
    for (const q of SW_PORTS) {
      if (seen.has(q) || vlanOf(q) !== vlanOf(o.port)) continue;
      seen.add(q); const r = go({ dev: SW, port: q }); if (r) return [step, ...r];
    }
    return null;
  };
  return go(s) || [];
}
export function consoleRouterOf(h) { // which router console the PC's COM port reaches (null if not a proper console path)
  const c = cableAt(h, 'COM'); if (!c || c.type !== 'console') return null;
  const o = otherEnd(c, h, 'COM'); return (isRouter(o.dev) && o.port === 'CON') ? o.dev : { wrong: o };
}
export function ifStatus(r, ifn) {
  const i = W.routers[r].running.ifaces[ifn]; if (!i) return null;
  if (i.shut) return { line: 'administratively down', proto: 'down' };
  if (isLoop(ifn)) return { line: 'up', proto: 'up' };
  return farLive(r, ifn) ? { line: 'up', proto: 'up' } : { line: 'down', proto: 'down' };
}
export const ifUp = (r, ifn) => { const s = ifStatus(r, ifn); return !!s && s.proto === 'up'; };
// The PC's network card has link when its jack is cabled to something live (Windows: «medios desconectados» otherwise).
export const hostLinkUp = h => farLive('PATCH', W.hosts[h].jack);
// A PC whose address is already used by the router port it is wired to (Windows marks it "Duplicado").
export const hostDup = h => { const host = W.hosts[h]; return !!(host && host.ip && hostLinkUp(h) && hostPeers(h).some(p => isRouter(p.dev) && W.routers[p.dev].running.ifaces[p.port].ip === host.ip)); };
export const macOfHost = h => '00e0.f7' + (/^PC\d$/.test(h) ? '1a.2b0' + h.slice(2) : '3c.' + (h.length * 1111 % 9999).toString().padStart(4, '0'));
export const macOfIf = (r, ifn) => `0001.6403.${(0xa800 + ROUTERS.indexOf(r) * 16 + PHYS.indexOf(ifn) + 1).toString(16)}`;
// IOS logs %IP-4-DUPADDR when an ARP from the link carries one of its own addresses.
export function dupScan(announce) {
  const now = new Set();
  for (const r of ROUTERS) for (const [ifn, i] of Object.entries(W.routers[r].running.ifaces)) {
    if (!i.ip || isLoop(ifn) || !ifUp(r, ifn)) continue;
    const p = ethPeers(r, ifn).find(q => (isRouter(q.dev) ? W.routers[q.dev].running.ifaces[q.port].ip : W.hosts[q.dev] && W.hosts[q.dev].ip) === i.ip);
    if (!p) continue;
    const k = r + '|' + ifn + '|' + i.ip; now.add(k);
    if (announce && !(W.dupSeen || new Set()).has(k)) {
      emit(r, `%IP-4-DUPADDR: Duplicate address ${i.ip} on ${longIf(ifn)}, sourced by ${isRouter(p.dev) ? macOfIf(p.dev, p.port) : macOfHost(p.dev)}`);
      log('IP', 'err', `${r} ${ifn}: dirección duplicada ${i.ip} (también la usa ${pcName(p.dev)}).`);
    }
  }
  W.dupSeen = now;
}
export function linkLed(dev, port) { // what the physical LED next to a jack shows
  if (isRouter(dev)) { if (port === 'CON') return 'off'; const s = ifStatus(dev, port); return s && s.line === 'up' ? 'green' : 'off'; }
  if (dev === 'PATCH') return 'none';
  if (dev === SW) { const s = stpState(port); return s === 'down' ? 'off' : s === 'forwarding' ? 'green' : 'amber'; }
  return 'off';
}

// Recompute layer-1/2 state, print IOS syslog lines, and let protocols react.
export function snapshot(announce) {
  const prev = W.status, now = {};
  for (const r of ROUTERS) for (const ifn of Object.keys(W.routers[r].running.ifaces)) now[r + '|' + ifn] = ifStatus(r, ifn);
  W.status = now;
  stpTrack();
  for (const [k, s] of Object.entries(now)) if (s && s.proto !== 'up') { const [r, ifn] = k.split('|'); for (const a of Object.keys(W.arp[r] || {})) if (a.startsWith(ifn + '|')) delete W.arp[r][a]; }
  for (const h of W.pcs || []) if (W.hosts[h] && !hostLinkUp(h)) W.arp[h] = {};
  if (!announce) return;
  let changed = false;
  for (const k of Object.keys(now)) {
    const a = prev[k], b = now[k], [r, ifn] = k.split('|');
    if (a && a.line === b.line && a.proto === b.proto) continue;
    changed = true;
    if (!a && b.line === 'administratively down') continue;
    const L = longIf(ifn);
    if (b.line === 'administratively down') emit(r, `%LINK-5-CHANGED: Interface ${L}, changed state to administratively down`);
    else emit(r, `%LINK-5-CHANGED: Interface ${L}, changed state to ${b.line}`);
    if (!a || a.proto !== b.proto) emit(r, `%LINEPROTO-5-UPDOWN: Line protocol on Interface ${L}, changed state to ${b.proto}`);
    log('IF', b.proto === 'up' ? 'ok' : 'warn', `${r} ${ifn}: ${b.line}/${b.proto}`);
  }
  for (const k of Object.keys(prev)) if (!now[k]) changed = true;
  if (changed) { W.rip.converged = false; if (W.bgp) W.bgp.converged = false; if (W.ripng) W.ripng.converged = false; if (W.ospf3) W.ospf3.converged = false; }
  dupScan(true);
  purgeDown(); if (W.ripng) ripngPurge();
  ospfOnChange();
  return changed;
}

// ---------------- Is the topology cabled as the guide asks? ----------------
// Router-to-router links: a cable between exactly those two ports. Each LAN: the router port and the
// PC's jack both go to the switch, into ports of the same VLAN group, and every LAN in a group of its own.
export function cablingCheck(e) {
  const out = [];
  for (const [a, ap, b, bp] of e.links) {
    const c = utpAt(a, ap), o = c && otherEnd(c, a, ap);
    out.push({ kind: 'link', a, ap, b, bp, ok: !!o && o.dev === b && o.port === bp,
      why: !c ? `${a} ${ap} no tiene cable UTP` : o.dev === b && o.port === bp ? '' : `${a} ${ap} llega a ${label(o)}, no a ${b} ${bp}` });
  }
  const lans = e.lans.map(([r, ifn, h, jack]) => {
    const cr = utpAt(r, ifn), cj = utpAt('PATCH', jack), sr = cr && otherEnd(cr, r, ifn), sj = cj && otherEnd(cj, 'PATCH', jack);
    let why = '';
    if (!cr) why = `${r} ${ifn} no tiene cable UTP`;
    else if (sr.dev === 'PATCH' && sr.port === jack) why = `${r} ${ifn} va directo a la toma ${jack}: en la topología la LAN pasa por el switch (${SW})`;
    else if (sr.dev !== SW) why = `${r} ${ifn} llega a ${label(sr)}, no al switch ${SW}`;
    else if (!cj) {
      // a cable from the router's switch group that ends in another jack: plugged into the wrong toma
      const q = SW_PORTS.find(x => x !== sr.port && vlanOf(x) === vlanOf(sr.port) && utpAt(SW, x) && otherEnd(utpAt(SW, x), SW, x).dev === 'PATCH');
      why = q ? `${SW} ${q} llega a la toma ${otherEnd(utpAt(SW, q), SW, q).port}, no a ${jack} (${pcName(h)})` : `la toma ${jack} (${pcName(h)}) no tiene cable`;
    }
    else if (sj.dev !== SW) why = `la toma ${jack} llega a ${label(sj)}, no al switch ${SW}`;
    else if (vlanOf(sr.port) !== vlanOf(sj.port)) why = `${r} ${ifn} está en ${SW} ${sr.port} (VLAN ${vlanOf(sr.port)}) y ${pcName(h)} en ${sj.port} (VLAN ${vlanOf(sj.port)}): grupos distintos del switch, no se ven`;
    return { kind: 'lan', r, ifn, h, jack, ok: !why, why, vlan: !why ? vlanOf(sr.port) : null };
  });
  for (const x of lans) {
    const twin = x.ok && lans.find(y => y !== x && y.ok && y.vlan === x.vlan);
    if (twin) { x.ok = false; x.why = `la LAN de ${x.r} y la de ${twin.r} están en el mismo grupo (VLAN ${x.vlan}): cada LAN va en su propio grupo de puertos`; }
  }
  // a cable from the switch to itself: inside one group it's a loop (STP blocks it); between groups it
  // joins two LANs into one broadcast domain (in IPv6, R2 and R3 would become RIPng/OSPFv3 neighbours)
  const sw = W.cables.filter(c => c.type === 'utp' && c.a.dev === SW && c.b.dev === SW).map(c => {
    const va = vlanOf(c.a.port), vb = vlanOf(c.b.port);
    return { kind: 'sw', ok: false, why: va === vb
      ? `el cable ${SW} ${c.a.port} ↔ ${c.b.port} es un bucle dentro de la VLAN ${va} (STP bloquea un extremo): no hace falta, quítalo`
      : `el cable ${SW} ${c.a.port} ↔ ${c.b.port} une la VLAN ${va} con la VLAN ${vb}: junta dos LAN en un solo dominio de broadcast, quítalo` };
  });
  return [...out, ...lans, ...sw];
}
export const cablingDone = e => cablingCheck(e).every(x => x.ok);

// ---------------- Export: cables currently connected ----------------
// Markdown text with the cables that are connected in the cage right now; the UI downloads it as .md.
export function cablingExport() {
  const cables = [...W.cables].sort((x, y) => x.id.localeCompare(y.id, undefined, { numeric: true }));
  const lines = [
    '# Cableado conectado — NETLAB · La Jaula',
    '',
    `- Topología: ${W.topo} · Sección ${W.X} · Grupo ${W.Y} · Simulación a t = ${W.time} s`,
    '',
    `- Cables conectados: **${cables.length}**`,
    '',
  ];
  if (!cables.length) {
    lines.push('## Cables', '', '_Ningún cable está conectado en este momento._');
  }
  for (const c of cables) {
    const kind = c.type === 'console' ? 'Cable de consola' : c.kind === 'cross' ? 'Cable cruzado' : 'Cable directo';
    const ends = [c.a, c.b].map(e => `**${label(e)}**`).join(' ↔ ');
    const conns = c.type === 'console' ? ' — el extremo DB-9 del PC se conecta al puerto CONSOLE RJ-45 del router' : '';
    lines.push(`## ${c.id} · ${kind}`, '', `- Extremos: ${ends}${conns}`);
  }
  return lines.join('\n') + '\n';
}
