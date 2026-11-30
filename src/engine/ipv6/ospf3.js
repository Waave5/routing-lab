import { ifUp, routerPeers } from '../cabling.js';
import { ip2i } from '../ip.js';
import { PHYS, ROUTERS, isLoop, longIf } from '../topology.js';
import { W, emit, log } from '../world.js';
import { connected6, has6, linkLocal, show6 } from './route6.js';

// =====================================================================
// OSPFv3 (Guía 4, RFC 5340): link state for IPv6. Enabled per interface
// ("ipv6 ospf <pid> area <a>"). The router ID is still 32 bits: with no IPv4
// address it must be set by hand ("router-id 1.1.1.1"). Neighbours are seen by
// their link-local address; DR/BDR election on Ethernet as in OSPFv2.
// =====================================================================
export function rid3(r) {
  const R = W.routers[r], c = R.running; if (!c.ospf3) return null;
  if (R.rid3) return R.rid3;
  if (c.ospf3.rid) return (R.rid3 = c.ospf3.rid);
  // like OSPFv2: highest IPv4 address (loopback first). Topología 2 has none.
  const ups = Object.entries(c.ifaces).filter(([n, i]) => i.ip && ifUp(r, n));
  const loops = ups.filter(([n]) => isLoop(n));
  const pool = (loops.length ? loops : ups).map(([, i]) => i.ip).sort((a, b) => ip2i(b) - ip2i(a));
  return pool[0] ? (R.rid3 = pool[0]) : null;
}
export function ospf3On(r, ifn) {
  const c = W.routers[r].running, i = c.ifaces[ifn];
  return !!(c.v6routing && c.ospf3 && i && i.ospf3 && i.ospf3.pid === c.ospf3.pid && has6(i) && ifUp(r, ifn) && rid3(r));
}
export const ifId = ifn => PHYS.indexOf(ifn) + 3;   // Gi0/0 → 3 on a 2911 (Interface ID shown by IOS)
export const ospf3Active = () => ROUTERS.some(r => W.routers[r].running.ospf3);

// Adjacencies that should exist right now.
function adjacencies() {
  const out = [], seen = new Set();
  for (const r of ROUTERS) for (const ifn of PHYS) {
    if (!ospf3On(r, ifn)) continue;
    for (const p of routerPeers(r, ifn)) {
      if (!ospf3On(p.dev, p.port)) continue;
      const k = [r + ifn, p.dev + p.port].sort().join(); if (seen.has(k)) continue; seen.add(k);
      const ia = W.routers[r].running.ifaces[ifn].ospf3.area, ib = W.routers[p.dev].running.ifaces[p.port].ospf3.area;
      const ra = rid3(r), rb = rid3(p.dev);
      if (ia !== ib) { out.push({ bad: `área ${ia} en ${r} ${ifn} y área ${ib} en ${p.dev} ${p.port}: el Hello lleva el área y no coincide`, a: r, ai: ifn, b: p.dev, bi: p.port }); continue; }
      if (ra === rb) { if (!W.ospf3.warned['nbr' + r + ifn]) { W.ospf3.warned['nbr' + r + ifn] = true; emit(r, `%OSPFv3-4-DUP_RTRID_NBR: OSPFv3 detected duplicate router-id ${ra} from ${show6(linkLocal(p.dev, p.port))} on interface ${longIf(ifn)}`); } out.push({ bad: `${r} y ${p.dev} tienen el mismo router ID ${ra}`, a: r, ai: ifn, b: p.dev, bi: p.port }); continue; }
      const dr = ip2i(ra) > ip2i(rb) ? r : p.dev;
      out.push({ a: r, ai: ifn, b: p.dev, bi: p.port, area: ia, dr, bdr: dr === r ? p.dev : r });
    }
  }
  return out;
}
const k6 = (net, len) => net.toString(16) + '/' + len;
export function ospf3Step() {
  const O = W.ospf3, adjs = adjacencies(), good = adjs.filter(a => !a.bad);
  // Two routers with the same router ID: their LSAs overwrite each other. Neighbours never form an
  // adjacency (see adjacencies); routers further apart break the SPF of everyone in the area.
  const byRid = {}; for (const r of ROUTERS) { const id = W.routers[r].running.ospf3 && rid3(r); if (id) (byRid[id] = byRid[id] || []).push(r); }
  const dup = new Set(Object.values(byRid).filter(l => l.length > 1).flat());
  for (const [id, l] of Object.entries(byRid)) if (l.length > 1 && !O.warned['dup' + id + l.join()]) {
    O.warned['dup' + id + l.join()] = true;
    for (const r of l) emit(r, `%OSPFv3-4-DUP_RTRID_AREA: Detected router with duplicate router ID ${id} in area 0`);
    log('OSPFv3', 'err', `${l.join(' y ')} tienen el mismo router ID ${id}: sus LSA se pisan y las rutas que dependen de ellos se pierden.`);
  }
  let changes = 0;
  const keys = new Set(good.map(a => a.a + a.ai + '|' + a.b + a.bi));
  for (const a of good) {
    const key = a.a + a.ai + '|' + a.b + a.bi; if (O.full.includes(key)) continue;
    changes++;
    for (const [me, myIf, nb] of [[a.a, a.ai, a.b], [a.b, a.bi, a.a]]) emit(me, `%OSPFv3-5-ADJCHG: Process ${W.routers[me].running.ospf3.pid}, Nbr ${rid3(nb)} on ${longIf(myIf)} from LOADING to FULL, Loading Done`);
    log('OSPFv3', 'ok', `${a.a} ↔ ${a.b}: vecinos FULL en área ${a.area} (Hello a FF02::5 desde sus link-local; DR = ${a.dr}).`);
  }
  for (const key of O.full) if (!keys.has(key)) {
    changes++; const [x, y] = key.split('|'), ra = x.slice(0, 2), rb = y.slice(0, 2), ia = x.slice(2), ib = y.slice(2);
    for (const [me, myIf, nb] of [[ra, ia, rb], [rb, ib, ra]]) if (W.routers[me].running.ospf3) emit(me, `%OSPFv3-5-ADJCHG: Process ${W.routers[me].running.ospf3.pid}, Nbr ${rid3(nb) || '0.0.0.0'} on ${longIf(myIf)} from FULL to DOWN, Neighbor Down: Interface down or detached`);
    log('OSPFv3', 'warn', `${ra} ↔ ${rb}: la vecindad OSPFv3 cae.`);
  }
  for (const a of adjs.filter(x => x.bad)) { const k = 'bad|' + a.a + a.ai; if (!O.warned[k]) { O.warned[k] = true; log('OSPFv3', 'err', `${a.a} ${a.ai} ↔ ${a.b} ${a.bi}: no forman vecindad: ${a.bad}.`); } }
  O.full = [...keys]; O.adjs = good;
  // SPF: each router floods its LSAs (one per enabled interface prefix); Dijkstra with cost 1 per GigabitEthernet hop.
  const before = JSON.stringify(Object.fromEntries(ROUTERS.map(r => [r, (O.routes[r] || []).map(x => k6(x.net, x.len) + x.metric).sort()])));
  for (const r of ROUTERS) {
    if (!W.routers[r].running.ospf3 || !rid3(r)) { O.routes[r] = []; continue; }
    const dist = { [r]: 0 }, first = { [r]: null }, q = [r], done = new Set();
    while (q.length) {
      q.sort((x, y) => dist[x] - dist[y]); const u = q.shift(); if (done.has(u)) continue; done.add(u);
      for (const a of good) {
        const [v, uIf, vIf] = a.a === u ? [a.b, a.ai, a.bi] : a.b === u ? [a.a, a.bi, a.ai] : [null];
        if (!v) continue;
        const d = dist[u] + 1;
        if (dist[v] == null || d < dist[v]) { dist[v] = d; first[v] = u === r ? { iface: uIf, ip: linkLocal(v, vIf), via: v } : first[u]; q.push(v); }
      }
    }
    const own = new Set(connected6(r).filter(x => x.code === 'C').map(x => k6(x.net, x.len)));
    const areasHere = new Set(Object.values(W.routers[r].running.ifaces).filter(i => i.ospf3).map(i => i.ospf3.area));
    const routes = new Map();
    for (const v of Object.keys(dist)) {
      if (v === r || dup.has(v) || dup.has(r)) continue;
      for (const [ifn, i] of Object.entries(W.routers[v].running.ifaces)) {
        if (!ospf3On(v, ifn) || !i.v6) continue;
        for (const x of connected6(v).filter(c => c.code === 'C' && c.iface === ifn)) {
          const k = k6(x.net, x.len); if (own.has(k)) continue;
          const metric = dist[v] + 1, cur = routes.get(k);
          if (!cur || metric < cur.metric) routes.set(k, { net: x.net, len: x.len, metric, nh: [first[v]], t: O.since[k + r] ?? W.time, code: areasHere.has(i.ospf3.area) ? 'O' : 'OI' });
        }
      }
    }
    O.routes[r] = [...routes.values()];
    for (const x of O.routes[r]) O.since[k6(x.net, x.len) + r] = x.t;
  }
  const after = JSON.stringify(Object.fromEntries(ROUTERS.map(r => [r, (O.routes[r] || []).map(x => k6(x.net, x.len) + x.metric).sort()])));
  if (before !== after) { changes++; log('OSPFv3', 'info', `SPF recalculado: ${ROUTERS.map(r => `${r} conoce ${(O.routes[r] || []).length} red(es) remota(s)`).join(', ')}.`); }
  O.converged = changes === 0;
  return changes;
}
export const ospf3Busy = () => ospf3Active() && !W.ospf3.converged;
export { show6 };
