import { ifUp } from './cabling.js';
import { ip2i, netOf, netStr } from './ip.js';
import { W } from './world.js';
import { bgpRoutes } from './bgp.js';

// ---------------- Routing table ----------------
export function connected(r) {
  const rows = [];
  for (const [n, i] of Object.entries(W.routers[r].running.ifaces)) {
    if (!i.ip || !ifUp(r, n)) continue;
    rows.push({ code: 'C', net: netStr(i.ip, i.len), len: i.len, iface: n, ad: 0, metric: 0 });
    rows.push({ code: 'L', net: i.ip, len: 32, iface: n, ad: 0, metric: 0 });
  }
  return rows;
}
// noBgp: the table BGP itself looks at to decide what "network" statements can originate.
export function routingTable(r, noBgp) {
  const rows = connected(r), have = new Set(rows.map(x => x.net + '/' + x.len));
  const cand = new Map();
  const cfg = W.routers[r].running;
  if (cfg.rip) for (const rt of W.rip.routes[r].values()) { if (rt.metric < 16) cand.set(rt.net + '/' + rt.len, { ...rt, code: 'R', ad: 120 }); }
  if (cfg.ospf) for (const rt of (W.ospf.routes[r] || [])) { const k = rt.net + '/' + rt.len, c = cand.get(k); if (!c || c.ad > 110) cand.set(k, { ...rt, code: 'O', ad: 110 }); }
  if (cfg.bgp && !noBgp) for (const rt of bgpRoutes(r)) { const k = rt.net + '/' + rt.len, c = cand.get(k); if (!c || c.ad > rt.ad) cand.set(k, { ...rt, code: 'B' }); }
  for (const [k, rt] of cand) {
    if (have.has(k)) continue;
    const nh = rt.nh.filter(h => ifUp(r, h.iface));
    if (nh.length) rows.push({ ...rt, nh });
  }
  rows.sort((a, b) => ip2i(a.net) - ip2i(b.net) || a.len - b.len);
  return rows;
}
export function lookup(r, dst) {
  let best = null;
  for (const rt of routingTable(r)) if (netOf(dst, rt.len) === ip2i(rt.net) && (!best || rt.len > best.len)) best = rt;
  return best;
}
export const learnedCount = r => routingTable(r).filter(x => x.code === 'R' || x.code === 'O' || x.code === 'B').length;
