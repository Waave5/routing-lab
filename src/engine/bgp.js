import { ethPeer, ifUp, isRouter } from './cabling.js';
import { ip2i, sameNet } from './ip.js';
import { routingTable } from './routing.js';
import { ROUTERS, isLoop } from './topology.js';
import { W, emit, log } from './world.js';

// =====================================================================
// BGP-4 (Guía 5): eBGP sessions between directly connected neighbours,
// path-vector route exchange (AS_PATH), loop prevention, AD 20 (eBGP) / 200 (iBGP).
// One simulation step = one exchange of UPDATE messages on every Established session.
// Config on a router: running.bgp = { asn, rid, nbrs: [{ ip, as }], nets: [{ net, len, mask }] }
// =====================================================================
export const bgpActive = () => ROUTERS.some(r => W.routers[r].running.bgp);
export function bgpReset() { W.bgp = { sess: {}, adjIn: {}, loc: {}, version: {}, converged: true, notified: {} }; }
const S = () => W.bgp || (bgpReset(), W.bgp);

export function bgpRid(r) {
  const R = W.routers[r], c = R.running; if (!c.bgp) return null;
  if (c.bgp.rid) return c.bgp.rid;
  if (R.bgpRid) return R.bgpRid;
  const ups = Object.entries(c.ifaces).filter(([n, i]) => i.ip && ifUp(r, n));
  const loops = ups.filter(([n]) => isLoop(n));
  const pool = (loops.length ? loops : ups).map(([, i]) => i.ip).sort((a, b) => ip2i(b) - ip2i(a));
  return pool.length ? (R.bgpRid = pool[0]) : null;
}
// The interface a neighbour address is reachable through (it must be on a connected network).
export function nbrIface(r, ip) {
  for (const [n, i] of Object.entries(W.routers[r].running.ifaces)) if (i.ip && !isLoop(n) && ifUp(r, n) && sameNet(ip, i.ip, i.len)) return n;
  return null;
}
// Who owns that IP on the other end of the wire?
function nbrDevice(r, ip) {
  const ifn = nbrIface(r, ip); if (!ifn) return null;
  const p = ethPeer(r, ifn); if (!p || !isRouter(p.dev)) return { ifn, dev: null };
  const pi = W.routers[p.dev].running.ifaces[p.port];
  return { ifn, dev: pi && pi.ip === ip ? p.dev : null, port: p.port };
}
const key = (r, ip) => r + '|' + ip;
const hex = n => (n >>> 0).toString(16).toUpperCase().padStart(4, '0');

// What the session to `nb` on router r should be right now, and why.
function desired(r, nb) {
  const c = W.routers[r].running.bgp;
  const d = nbrDevice(r, nb.ip);
  if (!d) return { st: 'Idle', why: `${nb.ip} no está en ninguna red conectada y activa de ${r}: eBGP necesita un vecino directamente conectado.` };
  if (!d.dev) return { st: 'Active', why: `${r} intenta abrir TCP 179 hacia ${nb.ip}, pero ningún router tiene esa dirección en el enlace ${d.ifn}.` };
  const pc = W.routers[d.dev].running.bgp;
  if (!pc) return { st: 'Active', why: `${d.dev} no ejecuta BGP: rechaza la conexión TCP 179.` };
  const myIp = W.routers[r].running.ifaces[d.ifn].ip;
  const back = pc.nbrs.find(x => x.ip === myIp);
  if (!back) return { st: 'Active', why: `${d.dev} no tiene "neighbor ${myIp}": no acepta la sesión que abre ${r}.` };
  if (nb.as !== pc.asn) return { st: 'Idle', wrongAs: { by: r, peer: d.dev, peerIp: nb.ip, myIp, got: pc.asn, want: nb.as }, why: `${r} espera AS ${nb.as} en ${nb.ip}, pero ${d.dev} anuncia AS ${pc.asn} en su OPEN: NOTIFICATION 2/2 (peer in wrong AS).` };
  if (back.as !== c.asn) return { st: 'Idle', wrongAs: { by: d.dev, got: c.asn, want: back.as }, why: `${d.dev} espera AS ${back.as} en ${myIp}, pero ${r} es AS ${c.asn}: NOTIFICATION 2/2 (peer in wrong AS).` };
  if (!bgpRid(r) || !bgpRid(d.dev)) return { st: 'Idle', why: `${r} o ${d.dev} no tiene router ID.` };
  return { st: 'Established', dev: d.dev, ifn: d.ifn, myIp, ibgp: nb.as === c.asn };
}

// Networks this router originates: "network" statements that match a non-BGP route exactly.
export function originated(r) {
  const c = W.routers[r].running.bgp; if (!c) return [];
  const rib = routingTable(r, true);
  const out = [];
  for (const n of c.nets) {
    const hit = rib.find(x => x.net === n.net && x.len === n.len);
    if (hit) out.push({ net: n.net, len: n.len, nh: '0.0.0.0', path: [], med: hit.metric || 0, weight: 32768, local: true, from: null });
  }
  return out;
}

function better(a, b) {               // BGP best-path selection (the steps that apply in this lab)
  if (a.weight !== b.weight) return a.weight > b.weight;
  if ((a.lp ?? 100) !== (b.lp ?? 100)) return (a.lp ?? 100) > (b.lp ?? 100);
  if (a.local !== b.local) return a.local;
  if (a.path.length !== b.path.length) return a.path.length < b.path.length;
  if (!!a.ibgp !== !!b.ibgp) return !a.ibgp;
  return ip2i(a.from || '0.0.0.0') < ip2i(b.from || '0.0.0.0');
}
function locRib(r) {
  const all = new Map();
  for (const p of originated(r)) all.set(p.net + '/' + p.len, [p]);
  for (const list of Object.values(S().adjIn[r] || {})) for (const p of list) { const k = p.net + '/' + p.len; if (!all.has(k)) all.set(k, []); all.get(k).push(p); }
  const res = new Map();
  for (const [k, ps] of all) { let best = ps[0]; for (const p of ps) if (better(p, best)) best = p; res.set(k, { paths: ps, best }); }
  return res;
}
export function bgpTable(r) { return [...locRib(r).entries()].sort((a, b) => ip2i(a[1].best.net) - ip2i(b[1].best.net)).map(([, v]) => v); }

// Routes BGP offers to the routing table (the router picks by administrative distance).
export function bgpRoutes(r) {
  const c = W.routers[r].running.bgp; if (!c) return [];
  const out = [];
  for (const { best } of locRib(r).values()) {
    if (best.local) continue;
    const ifn = nbrIface(r, best.nh); if (!ifn) continue;
    out.push({ net: best.net, len: best.len, metric: best.med ?? 0, nh: [{ ip: best.nh, iface: ifn, via: best.fromDev }], t: best.t, ad: best.ibgp ? 200 : 20, ibgp: !!best.ibgp });
  }
  return out;
}

// One step: update session states, then one round of UPDATEs on every Established session.
export function bgpStep() {
  const B = S(); let changes = 0;
  // 1. sessions
  for (const r of ROUTERS) {
    const c = W.routers[r].running.bgp;
    for (const k of Object.keys(B.sess)) if (k.startsWith(r + '|') && (!c || !c.nbrs.some(n => key(r, n.ip) === k))) { if (B.sess[k].st === 'Established') emit(r, `%BGP-5-ADJCHANGE: neighbor ${k.split('|')[1]} Down Neighbor deleted`); delete B.sess[k]; delete (B.adjIn[r] || {})[k.split('|')[1]]; changes++; }
    if (!c) { delete B.adjIn[r]; continue; }
    for (const nb of c.nbrs) {
      const k = key(r, nb.ip), d = desired(r, nb), s = B.sess[k] || (B.sess[k] = { st: 'Idle', since: W.time, rcvd: 0, sent: 0, up: false, why: '' });
      s.why = d.why || ''; s.ibgp = !!d.ibgp;
      const wa = d.wrongAs, tag = wa && wa.by === r ? wa.got + '/' + wa.want : null;
      if (tag && B.notified[k] !== tag) {
        B.notified[k] = tag;
        emit(r, `%BGP-3-NOTIFICATION: sent to neighbor ${nb.ip} 2/2 (peer in wrong AS) 2 bytes ${hex(wa.got)}`);
        emit(wa.peer, `%BGP-3-NOTIFICATION: received from neighbor ${wa.myIp} 2/2 (peer in wrong AS) 2 bytes ${hex(wa.got)}`);
        log('BGP', 'err', d.why);
      }
      if (!tag) delete B.notified[k];
      if (d.st === 'Established' && s.st !== 'Established') {
        s.st = 'Established'; s.since = W.time; s.up = true; s.dev = d.dev; changes++;
        emit(r, `%BGP-5-ADJCHANGE: neighbor ${nb.ip} Up`);
        log('BGP', 'ok', `${r} ↔ ${d.dev}: sesión ${d.ibgp ? 'iBGP' : 'eBGP'} Established (TCP 179, OPEN y KEEPALIVE intercambiados).`);
      } else if (d.st !== 'Established' && s.st === 'Established') {
        s.st = d.st; s.since = W.time; changes++;
        delete (B.adjIn[r] || {})[nb.ip];
        emit(r, `%BGP-5-ADJCHANGE: neighbor ${nb.ip} Down ${d.st === 'Idle' && !d.wrongAs ? 'Interface flap' : 'Peer closed the session'}`);
        log('BGP', 'warn', `${r}: la sesión con ${nb.ip} cae. ${d.why}`);
      } else if (d.st !== 'Established' && s.st !== d.st) { s.st = d.st; s.since = W.time; log('BGP', 'warn', `${r} → ${nb.ip}: ${d.st}. ${d.why}`); }
      if (s.st === 'Established') { s.sent++; s.rcvd++; }
    }
  }
  // 2. UPDATE round (synchronous: everyone advertises what it had at the start of the step)
  const ads = [];
  for (const r of ROUTERS) {
    const c = W.routers[r].running.bgp; if (!c) continue;
    const loc = locRib(r);
    for (const nb of c.nbrs) {
      const s = B.sess[key(r, nb.ip)]; if (!s || s.st !== 'Established') continue;
      const myIp = W.routers[r].running.ifaces[nbrIface(r, nb.ip)].ip, ibgp = nb.as === c.asn;
      const routes = [];
      for (const { best } of loc.values()) {
        if (ibgp && best.ibgp) continue;                        // iBGP split horizon
        routes.push({ net: best.net, len: best.len, path: ibgp ? best.path : [c.asn, ...best.path], nh: ibgp && !best.local ? best.nh : myIp,
          med: ibgp ? best.med : best.local ? best.med : undefined, lp: ibgp ? 100 : undefined });
      }
      ads.push({ from: r, fromIp: myIp, to: s.dev, routes, ibgp });
    }
  }
  for (const ad of ads) {
    const tc = W.routers[ad.to].running.bgp; if (!tc) continue;
    const accepted = [];
    for (const rt of ad.routes) {
      if (!ad.ibgp && rt.path.includes(tc.asn)) {
        log('BGP', 'muted', `${ad.to} descarta ${rt.net}/${rt.len} de ${ad.from}: el AS_PATH «${rt.path.join(' ')}» ya contiene su AS ${tc.asn} (prevención de bucles).`);
        continue;
      }
      accepted.push({ ...rt, from: ad.fromIp, fromDev: ad.from, weight: 0, ibgp: ad.ibgp, local: false });
    }
    const inn = B.adjIn[ad.to] || (B.adjIn[ad.to] = {});
    const prev = inn[ad.fromIp] || [], sig = l => l.map(x => `${x.net}/${x.len}:${x.path.join(' ')}:${x.nh}`).sort().join(',');
    if (sig(prev) !== sig(accepted)) {
      changes++;
      for (const rt of accepted) { const old = prev.find(x => x.net === rt.net && x.len === rt.len); rt.t = old && old.path.join(' ') === rt.path.join(' ') ? old.t : W.time; if (!old) log('BGP', 'ok', `${ad.to} aprende ${rt.net}/${rt.len} de ${ad.from} (${ad.fromIp}) con AS_PATH «${rt.path.join(' ') || '(vacío)'}».`); }
      for (const o of prev) if (!accepted.some(x => x.net === o.net && x.len === o.len)) log('BGP', 'warn', `${ad.to}: ${ad.from} retira ${o.net}/${o.len} (UPDATE con withdrawn routes).`);
      W.events.push({ type: 'bgp', from: ad.from, to: ad.to });
    } else for (const rt of accepted) { const old = prev.find(x => x.net === rt.net && x.len === rt.len); rt.t = old ? old.t : W.time; }
    inn[ad.fromIp] = accepted;
  }
  for (const r of ROUTERS) if (changes) B.version[r] = (B.version[r] || 1) + 1;
  B.converged = changes === 0;
  return changes;
}
export const bgpBusy = () => bgpActive() && !S().converged;
// clear ip bgp *: tear down every session of r; both ends see it go down and re-establish on the next step.
export function bgpClear(r) {
  const B = S();
  for (const k of Object.keys(B.sess)) {
    const [o, ip] = k.split('|'), s = B.sess[k];
    const mine = o === r, theirs = s.dev === r;
    if (!mine && !theirs) continue;
    if (s.st === 'Established') emit(o, `%BGP-5-ADJCHANGE: neighbor ${ip} Down ${mine ? 'User reset' : 'Peer closed the session'}`);
    s.st = 'Idle'; s.since = W.time; s.dev = null; delete (B.adjIn[o] || {})[ip];
  }
  B.converged = false;
}
