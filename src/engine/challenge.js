import { cableAt, cablingCheck, snapshot, stpSettle } from './cabling.js';
import { busy, tick } from './clock.js';
import { clone, i2ip, ip2i, lenToMask, majorOf, netStr, wildOf } from './ip.js';
import { ospfArea } from './ospf.js';
import { ROUTERS, blankCfg, expected } from './topology.js';
import { W, log } from './world.js';

// =====================================================================
// "Jaula rota": a correct Topología 1 left by the previous group, with faults injected.
// Fault kinds follow the "Errores frecuentes" table of the Referencia rápida.
// =====================================================================
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function protoCfg(r, e, proto) {
  const ifs = Object.entries(e[r]);
  if (proto === 'rip') return { rip: { version: 1, nets: [...new Set(ifs.map(([, [ip]]) => majorOf(ip)))], autoSummary: true }, ospf: null };
  return { rip: null, ospf: { pid: 1, rid: null, nets: ifs.map(([, [ip, len]]) => ({ net: netStr(ip, len), wild: wildOf(len), area: '0' })) } };
}
export const LINK_IFS = [['R1', 'G0/0'], ['R1', 'G0/1'], ['R2', 'G0/0'], ['R3', 'G0/0']];
export const LAN_IFS = [['R2', 'G0/1', 'PC1', 'B05'], ['R3', 'G0/1', 'PC2', 'F05']];
export const FAULT_KINDS = {
  shut: { cause: 'noshut', step: 1, proto: 'any' },
  port: { cause: 'cable', step: 1, proto: 'any' },
  jack: { cause: 'cable', step: 1, proto: 'any' },
  vlan: { cause: 'cable', step: 1, proto: 'any' },
  ifip: { cause: 'addr', step: 2, proto: 'any' },
  pc: { cause: 'pc', step: 2, proto: 'any' },
  net: { cause: 'network', step: 5, proto: 'any' },
  ver: { cause: 'version', step: 5, proto: 'rip' },
  wild: { cause: 'wildcard', step: 5, proto: 'ospf' },
  area: { cause: 'area', step: 5, proto: 'ospf' },
};
export const CAUSES = {
  noshut: 'Interfaz «administratively down»: falta no shutdown',
  cable: 'Cable desconectado o en el puerto, toma o grupo del switch equivocado',
  addr: 'IP de una interfaz del router distinta a la tabla',
  pc: 'IP, máscara o puerta de enlace del PC incorrecta',
  network: 'Falta un comando network: la red no se publica',
  version: 'RIP: versiones diferentes entre routers',
  wildcard: 'OSPF: se escribió la máscara en lugar de la wildcard',
  area: 'OSPF: área diferente en los extremos de un enlace',
};
export function makeFault(kind, R, used, proto) {
  const pick = a => a[Math.floor(R() * a.length)];
  const free = list => list.filter(x => !used.has(x[0] + '|' + x[1]));
  const take = (...ks) => ks.forEach(k => used.add(k));
  switch (kind) {
    case 'shut': { const c = free([...LINK_IFS, ...LAN_IFS.map(x => [x[0], x[1]])]); if (!c.length) return null; const [r, ifn] = pick(c); take(r + '|' + ifn); return { kind, dev: r, r, ifn }; }
    case 'port': { const c = free(LINK_IFS); if (!c.length) return null; const [r, ifn] = pick(c); take(r + '|' + ifn); return { kind, dev: r, r, ifn, wrong: 'G0/2' }; }
    case 'jack': { const c = free(LAN_IFS); if (!c.length) return null; const [r, ifn, h, jack] = pick(c); take(r + '|' + ifn, h + '|NIC'); const n = +jack.slice(1); const wrong = pick([jack[0] + String(n + 1).padStart(2, '0'), jack[0] + String(n - 1).padStart(2, '0'), String.fromCharCode(jack.charCodeAt(0) + 1) + jack.slice(1)]); return { kind, dev: r, r, ifn, h, jack, wrong }; }
    // the PC's cable in a switch port of another VLAN group (one that nobody else uses)
    case 'vlan': { const c = free(LAN_IFS); if (!c.length) return null; const [r, ifn, h, jack] = pick(c); const i = LAN_IFS.findIndex(x => x[2] === h); take(r + '|' + ifn, h + '|NIC'); return { kind, dev: h, r, ifn, h, jack, right: 'Fa0/' + (i * 8 + 2), wrong: 'Fa0/' + (((i + 1) % 3) * 8 + 5) }; }
    case 'ifip': {
      const c = free([['R2', 'G0/1'], ['R3', 'G0/1'], ['R2', 'G0/0'], ['R3', 'G0/0']]); if (!c.length) return null; const [r, ifn] = pick(c); take(r + '|' + ifn);
      return { kind, dev: r, r, ifn, variant: ifn === 'G0/1' ? 'gw' : 'typo' };
    }
    case 'pc': { const c = free([['PC1', 'NIC'], ['PC2', 'NIC']]); if (!c.length) return null; const [h] = pick(c); take(h + '|NIC'); return { kind, dev: h, h, variant: pick(['gw', 'nogw', 'ip']) }; }
    case 'net': { const c = free([['R2', 'G0/1'], ['R3', 'G0/1'], ['R2', 'Loopback2'], ['R3', 'Loopback3'], ['R1', 'G0/1'], ['R1', 'G0/0']]); if (!c.length) return null; const [r, ifn] = pick(c); take(r + '|' + ifn, r + '|proto'); return { kind, dev: r, r, ifn }; }
    case 'ver': { const c = ['R1', 'R2', 'R3'].filter(r => !used.has(r + '|proto')); if (!c.length) return null; const r = pick(c); take(r + '|proto'); return { kind, dev: r, r }; }
    case 'wild': { const c = free([['R2', 'G0/1'], ['R3', 'G0/1'], ['R1', 'G0/0'], ['R1', 'G0/1']]); if (!c.length) return null; const [r, ifn] = pick(c); take(r + '|' + ifn, r + '|proto'); return { kind, dev: r, r, ifn }; }
    case 'area': { const c = ['R2', 'R3'].filter(r => !used.has(r + '|proto')); if (!c.length) return null; const r = pick(c); take(r + '|proto'); return { kind, dev: r, r }; }
  }
}
export function applyFault(f, e) {
  const cfg = f.r ? W.routers[f.r].running : null;
  switch (f.kind) {
    case 'shut': cfg.ifaces[f.ifn].shut = true; break;
    case 'port': { const c = cableAt(f.r, f.ifn); const end = c.a.dev === f.r && c.a.port === f.ifn ? c.a : c.b; end.port = f.wrong; break; }
    case 'jack': { const c = cableAt('PATCH', f.jack); const end = c.a.dev === 'PATCH' ? c.a : c.b; end.port = f.wrong; break; }
    case 'vlan': { const c = cableAt('PATCH', f.jack); const end = c.a.dev === 'PATCH' ? c.b : c.a; end.port = f.wrong; break; }
    case 'ifip': { const [ip] = e[f.r][f.ifn], o = ip.split('.'); f.bad = f.variant === 'gw' ? `${o[0]}.${o[1]}.${o[2]}.254` : `${o[0]}.${o[1]}.${+o[2] / 10}.${o[3]}`; cfg.ifaces[f.ifn].ip = f.bad; break; }
    // Only faults that really break the lab on Cisco gear. (A /16 mask on the PC, or the other LAN's
    // gateway, would still work there because IOS answers with proxy ARP.)
    case 'pc': {
      const H = W.hosts[f.h], o = H.ip.split('.');
      if (f.variant === 'gw') { const g = H.gw.split('.'); H.gw = `${g[0]}.${g[1]}.${g[2]}.254`; }
      else if (f.variant === 'nogw') H.gw = null;
      else H.ip = `${o[0]}.${o[1]}.${+o[2] / 10}.${o[3]}`;
      f.bad = { ip: H.ip, gw: H.gw };
      break;
    }
    case 'net': {
      const [ip, len] = e[f.r][f.ifn];
      if (cfg.rip) cfg.rip.nets = cfg.rip.nets.filter(n => n !== majorOf(ip));
      else cfg.ospf.nets = cfg.ospf.nets.filter(n => n.net !== netStr(ip, len));
      break;
    }
    case 'ver': cfg.rip.version = 2; break;
    case 'wild': { const [ip, len] = e[f.r][f.ifn], n = cfg.ospf.nets.find(x => x.net === netStr(ip, len)); n.wild = lenToMask(len); n.net = i2ip((ip2i(netStr(ip, len)) & ~ip2i(n.wild)) >>> 0); break; }
    case 'area': cfg.ospf.nets.forEach(n => n.area = '1'); break;
  }
}
export function faultFixed(f, e) {
  const cfg = f.r ? W.routers[f.r].running : null;
  const chk = cablingCheck(e);
  switch (f.kind) {
    case 'shut': return !!cfg.ifaces[f.ifn] && !cfg.ifaces[f.ifn].shut;
    case 'port': return chk.some(x => x.kind === 'link' && x.ok && ((x.a === f.r && x.ap === f.ifn) || (x.b === f.r && x.bp === f.ifn)));
    case 'jack': case 'vlan': return chk.some(x => x.kind === 'lan' && x.ok && x.h === f.h);
    case 'ifip': { const i = cfg.ifaces[f.ifn], [ip, len] = e[f.r][f.ifn]; return !!i && i.ip === ip && i.len === len; }
    case 'pc': { const H = W.hosts[f.h], x = e[f.h]; return H.ip === x.ip && H.len === x.len && H.gw === x.gw; }
    case 'net': { const [ip] = e[f.r][f.ifn]; if (cfg.rip) return cfg.rip.nets.includes(majorOf(ip)); return !!cfg.ospf && ospfArea(f.r, f.ifn) === '0'; }
    case 'ver': return !!cfg.rip && ROUTERS.every(r => { const c = W.routers[r].running; return c.rip && (c.rip.version == null || c.rip.version === 1); });
    case 'wild': return !!cfg.ospf && ospfArea(f.r, f.ifn) === '0';
    case 'area': return !!cfg.ospf && Object.keys(e[f.r]).filter(k => k !== 'cabling').every(ifn => ospfArea(f.r, ifn) === '0');
  }
  return false;
}
// Builds the whole lab correctly, breaks it, saves it to NVRAM and lets the protocol converge.
export function buildBroken(proto, nFaults, seed) {
  const e = expected(W.X, W.Y), R = rng(seed);
  W.cables = []; W.cableSeq = 1;
  for (const [a, ap, b, bp] of e.cabling) W.cables.push({ id: 'C' + (W.cableSeq++), type: 'utp', a: { dev: a, port: ap }, b: { dev: b, port: bp } });
  W.cables.push({ id: 'C' + (W.cableSeq++), type: 'console', a: { dev: 'PC1', port: 'COM' }, b: { dev: 'R1', port: 'CON' } });
  for (const r of ROUTERS) {
    const Rr = W.routers[r], c = blankCfg(); c.hostname = r;
    for (const [ifn, [ip, len]] of Object.entries(e[r])) c.ifaces[ifn] = { ip, len, shut: false };
    Object.assign(c, protoCfg(r, e, proto));
    Rr.running = c; Rr.booted = true; Rr.rid = null; Rr.sess = { mode: 'user', iface: null, proc: null, pending: null }; Rr.debug = {};
  }
  for (const h of ['PC1', 'PC2']) Object.assign(W.hosts[h], { ip: e[h].ip, len: e[h].len, gw: e[h].gw });
  // choose fault kinds (distinct), weighted so every challenge mixes layers
  const kinds = Object.keys(FAULT_KINDS).filter(k => FAULT_KINDS[k].proto === 'any' || FAULT_KINDS[k].proto === proto);
  const used = new Set(), faults = [];
  const order = kinds.map(k => [k, R()]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  for (const k of order) { if (faults.length >= nFaults) break; const f = makeFault(k, R, used, proto); if (f) faults.push(f); }
  faults.forEach((f, i) => { f.i = i; applyFault(f, e); });
  for (const r of ROUTERS) W.routers[r].startup = clone(W.routers[r].running);
  W.rip = { routes: {}, lastAds: {}, round: 0, converged: false, delta: {} }; for (const r of ROUTERS) W.rip.routes[r] = new Map();
  W.ospf = { phase: 0, adjs: [], fullKeys: [], lsas: {}, netLsas: {}, seq: {}, lsdb: {}, spf: {}, routes: {}, installedAt: 0 };
  for (const k of Object.keys(W.arp)) W.arp[k] = {};
  W.status = {}; snapshot(false); stpSettle();
  for (let i = 0; i < 40 && busy(); i++) tick();
  // a lab left running for a while: time and protocol state are steady, console buffers empty
  W.consoleOut = []; W.events = []; W.log = []; W.progress = {}; W.visited = {}; W.lastTrace = null;
  W.challenge = { proto, n: nFaults, seed, faults, startedAt: W.time };
  log('SIM', 'warn', `Jaula rota cargada (${proto === 'rip' ? 'RIPv1' : 'OSPF'}, ${faults.length} falla(s), código ${proto.toUpperCase()}-${nFaults}-${seed}). El grupo anterior guardó esta configuración en NVRAM.`);
  return W.challenge;
}
export function challengeStatus() {
  const C = W.challenge; if (!C) return null; const e = expected(W.X, W.Y);
  return C.faults.map(f => ({ ...f, fixed: faultFixed(f, e), cause: FAULT_KINDS[f.kind].cause, step: FAULT_KINDS[f.kind].step }));
}
