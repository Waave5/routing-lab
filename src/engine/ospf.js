import { ethPeer, ifUp, isRouter } from './cabling.js';
import { clone, ip2i, netStr, sameNet } from './ip.js';
import { connected } from './routing.js';
import { PHYS, ROUTERS, isLoop, longIf, ospfCost } from './topology.js';
import { W, emit, log } from './world.js';

// =====================================================================
// OSPF (single process, broadcast Ethernet segments with DR/BDR)
// =====================================================================
export const OSPF_PHASES = ['Sin vecinos', 'Hello · 2-Way · elección DR/BDR', 'DBD · ExStart/Exchange', 'LSR/LSU · Full · LSDB sincronizada', 'SPF · Dijkstra', 'Rutas instaladas'];
export function ospfArea(r, ifn) {
  const c = W.routers[r].running, i = c.ifaces[ifn];
  if (!c.ospf || !i || !i.ip) return null;
  const nets = [...c.ospf.nets].sort((a, b) => ip2i(a.wild) - ip2i(b.wild));
  for (const n of nets) { const w = ip2i(n.wild); if (((ip2i(i.ip) & ~w) >>> 0) === ((ip2i(n.net) & ~w) >>> 0)) return n.area; }
  return null;
}
export const ospfOn = (r, ifn) => ospfArea(r, ifn) != null && ifUp(r, ifn);
export function ridOf(r) {
  const R = W.routers[r], c = R.running; if (!c.ospf) return null;
  if (R.rid) return R.rid;
  if (c.ospf.rid) return (R.rid = c.ospf.rid);
  const ups = Object.entries(c.ifaces).filter(([n, i]) => i.ip && ifUp(r, n));
  const loops = ups.filter(([n]) => isLoop(n));
  const pool = (loops.length ? loops : ups).map(([, i]) => i.ip).sort((a, b) => ip2i(b) - ip2i(a));
  if (!pool.length) return null;
  return (R.rid = pool[0]);
}
export function ospfAdjs(quiet) {
  const out = [], seen = new Set();
  for (const r of ROUTERS) for (const ifn of PHYS) {
    if (!ospfOn(r, ifn)) continue;
    const p = ethPeer(r, ifn); if (!p || !isRouter(p.dev)) continue;
    const key = [r + ifn, p.dev + p.port].sort().join('~'); if (seen.has(key)) continue; seen.add(key);
    const ia = W.routers[r].running.ifaces[ifn], ib = W.routers[p.dev].running.ifaces[p.port];
    if (!ospfOn(p.dev, p.port)) { if (!quiet) log('OSPF', 'warn', `${r} envía Hello por ${ifn} a 224.0.0.5 pero ${p.dev} ${p.port} no participa en OSPF (sin sentencia network que la cubra).`); continue; }
    if (ia.len !== ib.len || !sameNet(ia.ip, ib.ip, ia.len)) { if (!quiet) log('OSPF', 'warn', `${r} ${ifn} y ${p.dev} ${p.port} no están en la misma subred: los Hello se ignoran.`); continue; }
    const aa = ospfArea(r, ifn), ab = ospfArea(p.dev, p.port);
    if (aa !== ab) { if (!quiet) log('OSPF', 'err', `${r} ${ifn} (área ${aa}) y ${p.dev} ${p.port} (área ${ab}): el área del Hello no coincide → no hay vecindad.`); continue; }
    const ra = ridOf(r), rb = ridOf(p.dev);
    if (!ra || !rb) continue;
    if (ra === rb) { if (!quiet) log('OSPF', 'err', `${r} y ${p.dev} tienen el mismo Router ID ${ra} → no forman vecindad.`); continue; }
    const drR = ip2i(ra) > ip2i(rb) ? r : p.dev;
    const drIf = drR === r ? ifn : p.port;
    out.push({ a: r, ai: ifn, b: p.dev, bi: p.port, area: aa, net: netStr(ia.ip, ia.len), len: ia.len, dr: drR, bdr: drR === r ? p.dev : r, drIp: W.routers[drR].running.ifaces[drIf].ip, key });
  }
  return out;
}
export function buildLSA(r, adjs) {
  const links = []; const c = W.routers[r].running;
  for (const [n, i] of Object.entries(c.ifaces)) {
    if (!ospfOn(r, n)) continue;
    if (isLoop(n)) { links.push({ type: 'stub', net: i.ip, len: 32, cost: 1, iface: n, note: 'loopback → /32' }); continue; }
    const adj = adjs.find(a => (a.a === r && a.ai === n) || (a.b === r && a.bi === n));
    if (adj) links.push({ type: 'transit', drIp: adj.drIp, cost: ospfCost(n), iface: n, myIp: i.ip });
    else links.push({ type: 'stub', net: netStr(i.ip, i.len), len: i.len, cost: ospfCost(n), iface: n });
  }
  return links;
}
export function ospfFlood(announce) {
  const O = W.ospf; O.adjs = ospfAdjs(true);
  O.netLsas = {};
  for (const a of O.adjs) O.netLsas[a.drIp] = { drIp: a.drIp, dr: a.dr, net: a.net, len: a.len, attached: [a.a, a.b].sort() };
  for (const r of ROUTERS) {
    if (!W.routers[r].running.ospf || !ridOf(r)) { delete O.lsas[r]; continue; }
    const links = buildLSA(r, O.adjs), js = JSON.stringify(links);
    if (!O.lsas[r] || O.lsas[r].js !== js) {
      O.seq[r] = (O.seq[r] || 0x80000000) + 1; O.lsas[r] = { links, js, seq: O.seq[r], rid: ridOf(r) };
      if (announce) log('OSPF', 'info', `${r} origina un nuevo Router LSA (tipo 1, seq 0x${O.seq[r].toString(16)}) y lo inunda.`);
    }
  }
  O.lsdb = {};
  for (const r of ROUTERS) {
    if (!O.lsas[r]) continue;
    const seen = new Set([r]), q = [r];
    while (q.length) { const u = q.shift(); for (const a of O.adjs) { const v = a.a === u ? a.b : a.b === u ? a.a : null; if (v && !seen.has(v)) { seen.add(v); q.push(v); } } }
    const rl = Object.fromEntries([...seen].filter(x => O.lsas[x]).sort().map(x => [x, O.lsas[x]]));
    const nl = Object.fromEntries(Object.values(O.netLsas).filter(n => seen.has(n.dr)).map(n => [n.drIp, n]));
    O.lsdb[r] = { routers: rl, nets: nl };
  }
  O.fullKeys = O.adjs.map(a => a.key);
}
export function dijkstra(src, db) {
  const rN = Object.keys(db.routers), nN = Object.keys(db.nets).map(k => 'N:' + k);
  const nodes = [...rN, ...nN];
  const dist = { [src]: 0 }, prev = { [src]: [] }, nh = { [src]: [] }, direct = {}, visited = new Set(), steps = [];
  const edges = u => {
    if (u.startsWith('N:')) {
      const n = db.nets[u.slice(2)];
      return n.attached.filter(v => db.routers[v] && db.routers[v].links.some(l => l.type === 'transit' && l.drIp === n.drIp)).map(v => ({ v, c: 0 }));
    }
    return db.routers[u].links.filter(l => l.type === 'transit' && db.nets[l.drIp] && db.nets[l.drIp].attached.includes(u)).map(l => ({ v: 'N:' + l.drIp, c: l.cost, iface: l.iface }));
  };
  steps.push({ u: null, relax: [], dist: { ...dist }, prev: clone(prev), visited: [] });
  while (true) {
    const cand = nodes.filter(n => !visited.has(n) && dist[n] !== undefined).sort((a, b) => dist[a] - dist[b] || (a < b ? -1 : 1));
    if (!cand.length) break;
    const u = cand[0]; visited.add(u); const relax = [];
    for (const e of edges(u)) {
      const v = e.v;
      if (visited.has(v)) { relax.push({ u, v, c: e.c, res: 'visited' }); continue; }
      const cd = dist[u] + e.c, old = dist[v];
      let hops;
      if (u === src) { hops = []; direct[v] = e.iface; }
      else if (u.startsWith('N:') && direct[u] !== undefined) {
        const n = db.nets[u.slice(2)], vl = db.routers[v].links.find(l => l.type === 'transit' && l.drIp === n.drIp);
        hops = [{ ip: vl.myIp, iface: direct[u], via: v }];
      } else hops = nh[u];
      if (old === undefined || cd < old) { dist[v] = cd; prev[v] = [u]; nh[v] = clone(hops); relax.push({ u, v, c: e.c, du: dist[u], cand: cd, old, res: 'better' }); }
      else if (cd === old) { prev[v].push(u); for (const h of hops) if (!nh[v].some(x => x.ip === h.ip)) nh[v].push({ ...h }); relax.push({ u, v, c: e.c, du: dist[u], cand: cd, old, res: 'equal' }); }
      else relax.push({ u, v, c: e.c, du: dist[u], cand: cd, old, res: 'worse' });
    }
    steps.push({ u, du: dist[u], relax, dist: { ...dist }, prev: clone(prev), visited: [...visited] });
  }
  const own = new Set(connected(src).map(x => x.net + '/' + x.len));
  const best = new Map();
  const offer = (net, len, m, hops) => {
    const k = net + '/' + len; if (own.has(k) || !hops || !hops.length) return;
    const cur = best.get(k);
    if (!cur || m < cur.metric) best.set(k, { net, len, metric: m, nh: clone(hops) });
    else if (m === cur.metric) for (const h of hops) if (!cur.nh.some(x => x.ip === h.ip)) cur.nh.push({ ...h });
  };
  for (const u of Object.keys(dist)) {
    if (u === src) continue;
    if (u.startsWith('N:')) { const n = db.nets[u.slice(2)]; offer(n.net, n.len, dist[u], nh[u]); continue; }
    for (const l of db.routers[u].links) if (l.type === 'stub') offer(l.net, l.len, dist[u] + l.cost, nh[u]);
  }
  for (const v of best.values()) v.nh.sort((a, b) => ip2i(a.ip) - ip2i(b.ip));
  return { dist, prev, steps, routes: [...best.values()] };
}
export function ospfActive() { return ROUTERS.some(r => W.routers[r].running.ospf); }
export function ospfStep() {
  const O = W.ospf, p = O.phase;
  if (p === 0) {
    O.adjs = ospfAdjs(false);
    for (const r of ROUTERS) if (W.routers[r].running.ospf && !ridOf(r)) { log('OSPF', 'err', `${r}: %OSPF-4-NORTRID: el proceso no tiene Router ID (ninguna interfaz up con IP) y no puede iniciar.`); if (!W.routers[r].nortridSaid) emit(r, `%OSPF-4-NORTRID: OSPF process ${W.routers[r].running.ospf.pid} failed to allocate unique router-id and cannot start`); W.routers[r].nortridSaid = true; }
    for (const r of ROUTERS) for (const n of PHYS) if (ospfOn(r, n)) W.events.push({ type: 'ospf', from: r, port: n });
    for (const a of O.adjs) {
      log('OSPF', 'ok', `${a.a} (RID ${ridOf(a.a)}) ↔ ${a.b} (RID ${ridOf(a.b)}) en ${a.net}/${a.len}: Hello con área ${a.area}, hello 10 s y dead 40 s coincidentes → 2-Way.`);
      log('OSPF', 'info', `Elección en ${a.net}/${a.len}: DR = ${a.dr} (mayor Router ID con prioridad 1), BDR = ${a.bdr}. La elección no es preferente: en un arranque escalonado gana el que llegó primero.`);
    }
    if (!O.adjs.length) log('OSPF', 'warn', 'Hellos enviados, pero no se formó ninguna vecindad todavía.');
  } else if (p === 1) {
    for (const a of O.adjs) { W.events.push({ type: 'ospf', from: a.a, port: a.ai }); const m = ip2i(ridOf(a.a)) > ip2i(ridOf(a.b)) ? a.a : a.b; log('OSPF', 'info', `${a.a} ↔ ${a.b}: ExStart (maestro = ${m}) → Exchange: intercambian DBD con los encabezados de sus LSA.`); }
  } else if (p === 2) {
    ospfFlood(false);
    for (const a of O.adjs) {
      W.events.push({ type: 'ospf', from: a.b, port: a.bi });
      log('OSPF', 'info', `${a.a} ↔ ${a.b}: Loading (LSR → LSU → LSAck) → Full.`);
      emit(a.a, `%OSPF-5-ADJCHG: Process ${W.routers[a.a].running.ospf.pid}, Nbr ${ridOf(a.b)} on ${longIf(a.ai)} from LOADING to FULL, Loading Done`);
      emit(a.b, `%OSPF-5-ADJCHG: Process ${W.routers[a.b].running.ospf.pid}, Nbr ${ridOf(a.a)} on ${longIf(a.bi)} from LOADING to FULL, Loading Done`);
    }
    for (const r of ROUTERS) if (O.lsdb[r]) log('OSPF', 'ok', `LSDB de ${r}: ${Object.keys(O.lsdb[r].routers).length} Router LSA + ${Object.keys(O.lsdb[r].nets).length} Network LSA (tipo 2, originados por el DR).`);
  } else if (p === 3) {
    O.spf = {};
    for (const r of ROUTERS) if (O.lsdb[r]) { O.spf[r] = dijkstra(r, O.lsdb[r]); log('OSPF', 'ok', `${r} ejecuta Dijkstra sobre su LSDB: ${O.spf[r].steps.length - 1} nodos fijados, ${O.spf[r].routes.length} prefijos remotos.`); }
  } else if (p === 4) {
    O.routes = {};
    for (const r of ROUTERS) if (O.spf[r]) {
      O.routes[r] = O.spf[r].routes.map(x => ({ ...clone(x), t: W.time }));
      for (const rt of O.routes[r]) log('OSPF', 'ok', `${r} instala O ${rt.net}/${rt.len} [110/${rt.metric}] vía ${rt.nh.map(h => h.ip).join(', ')}`);
    }
  }
  O.phase++;
}
export let ospfBusy = false;
export function ospfOnChange() {
  if (ospfBusy || !W.ospf) return; ospfBusy = true;
  const O = W.ospf;
  for (const r of ROUTERS) if (!W.routers[r].running.ospf) { delete O.routes[r]; W.routers[r].rid = null; }
  if (ospfActive()) {
    const adjs = ospfAdjs(true), fresh = adjs.filter(a => !O.fullKeys.includes(a.key));
    if (fresh.length) { if (O.phase > 0) log('OSPF', 'info', `Nuevo vecino posible (${fresh.map(a => a.a + '↔' + a.b).join(', ')}): vuelve a empezar el intercambio de Hellos.`); O.phase = 0; }
    else if (O.phase >= 3) {
      const before = JSON.stringify([O.lsas, O.netLsas]); ospfFlood(true);
      if (JSON.stringify([O.lsas, O.netLsas]) !== before) { O.phase = 3; log('OSPF', 'info', 'La LSDB cambió: falta recalcular Dijkstra e instalar rutas.'); }
    } else if (O.phase > 0 && adjs.length < O.adjs.length) O.phase = 0;
  }
  ospfBusy = false;
}
