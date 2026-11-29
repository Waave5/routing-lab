import { ospfOnChange } from './ospf.js';
import { purgeDown } from './rip.js';
import { ROUTERS, isLoop, longIf } from './topology.js';
import { W, emit, log } from './world.js';

// ---------------- Cabling & layer 1 ----------------
export const isRouter = d => !!(W.routers[d]);
export const cableAt = (dev, port) => W.cables.find(c => (c.a.dev === dev && c.a.port === port) || (c.b.dev === dev && c.b.port === port));
export const otherEnd = (c, dev, port) => (c.a.dev === dev && c.a.port === port) ? c.b : c.a;
export function connectorOf(dev, port) {
  if (dev === 'PATCH') return 'rj45';
  if (isRouter(dev)) return 'rj45';          // G0/x and CONSOLE are RJ-45 jacks
  if (W.hosts[dev] && port === 'COM') return 'db9';
  return null;
}
export function addCable(type, a, b) {
  if (a.dev === b.dev && a.port === b.port) return { ok: false, msg: 'Los dos extremos son el mismo puerto.' };
  for (const e of [a, b]) if (cableAt(e.dev, e.port)) return { ok: false, msg: `${label(e)} ya tiene un cable. Desconéctalo primero.` };
  const ca = connectorOf(a.dev, a.port), cb = connectorOf(b.dev, b.port);
  if (type === 'utp' && (ca !== 'rj45' || cb !== 'rj45')) return { ok: false, msg: 'Un patch cord UTP tiene conectores RJ-45 en ambos extremos: no entra en el puerto serial DB-9 del PC.' };
  if (type === 'console') {
    const db = [ca, cb].filter(x => x === 'db9').length, rj = [ca, cb].filter(x => x === 'rj45').length;
    if (db !== 1 || rj !== 1) return { ok: false, msg: 'El cable de consola tiene un extremo RJ-45 (va al router) y otro DB-9 (va al puerto serial del PC).' };
  }
  const c = { id: 'C' + (W.cableSeq++), type, a, b };
  W.cables.push(c);
  log('CABLE', 'info', `Cable ${type === 'utp' ? 'UTP' : 'de consola'}: ${label(a)} ↔ ${label(b)}`);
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
  if (W.hosts[e.dev]) return `${e.dev === 'PC1' ? 'PC-1' : e.dev === 'PC2' ? 'PC-2' : e.dev} ${e.port}`;
  return e.dev + ' ' + e.port;
}
// Ethernet neighbour of a router G port: another router G port, or the PC wired behind a patch-panel jack.
export function ethPeer(r, ifn) {
  const c = cableAt(r, ifn); if (!c || c.type !== 'utp') return null;
  const o = otherEnd(c, r, ifn);
  if (o.dev === 'PATCH') return { dev: W.patch[o.port], port: 'NIC', via: o.port };
  if (isRouter(o.dev) && o.port.startsWith('G')) return { dev: o.dev, port: o.port };
  return null;
}
export function hostPeer(h) {
  const host = W.hosts[h]; const c = cableAt('PATCH', host.jack); if (!c || c.type !== 'utp') return null;
  const o = otherEnd(c, 'PATCH', host.jack);
  return (isRouter(o.dev) && o.port.startsWith('G')) ? { dev: o.dev, port: o.port } : null;
}
export function consoleRouterOf(h) { // which router console the PC's COM port reaches (null if not a proper console path)
  const c = cableAt(h, 'COM'); if (!c || c.type !== 'console') return null;
  const o = otherEnd(c, h, 'COM'); return (isRouter(o.dev) && o.port === 'CON') ? o.dev : { wrong: o };
}
export function ifStatus(r, ifn) {
  const i = W.routers[r].running.ifaces[ifn]; if (!i) return null;
  if (i.shut) return { line: 'administratively down', proto: 'down' };
  if (isLoop(ifn)) return { line: 'up', proto: 'up' };
  const p = ethPeer(r, ifn);
  if (!p) return { line: 'down', proto: 'down' };
  if (isRouter(p.dev) && W.routers[p.dev].running.ifaces[p.port].shut) return { line: 'down', proto: 'down' };
  return { line: 'up', proto: 'up' };
}
export const ifUp = (r, ifn) => { const s = ifStatus(r, ifn); return !!s && s.proto === 'up'; };
export const hostLinkUp = h => { const p = hostPeer(h); return !!p && !W.routers[p.dev].running.ifaces[p.port].shut; };
export function linkLed(dev, port) { // what the physical LED next to a jack shows
  if (isRouter(dev)) { if (port === 'CON') return 'off'; const s = ifStatus(dev, port); return s && s.line === 'up' ? 'green' : 'off'; }
  if (dev === 'PATCH') return 'none';
  return 'off';
}

// Recompute layer-1/2 state, print IOS syslog lines, and let protocols react.
export function snapshot(announce) {
  const prev = W.status, now = {};
  for (const r of ROUTERS) for (const ifn of Object.keys(W.routers[r].running.ifaces)) now[r + '|' + ifn] = ifStatus(r, ifn);
  W.status = now;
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
  if (changed) W.rip.converged = false;
  purgeDown();
  ospfOnChange();
  return changed;
}
