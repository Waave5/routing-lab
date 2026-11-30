import { ifStatus } from '../cabling.js';
import { hms, pad } from '../ip.js';
import { W } from '../world.js';
import { isLoop, longIf } from '../topology.js';
import { addrs6, routingTable6, show6 } from '../ipv6/route6.js';
import { ripngOn } from '../ipv6/ripng.js';
import { ifId, ospf3On, rid3 } from '../ipv6/ospf3.js';

// ---- show ipv6 … (Guía 4) ----
const order = c => Object.keys(c.ifaces).sort((a, b) => (isLoop(a) === isLoop(b) ? (a < b ? -1 : 1) : isLoop(a) ? 1 : -1));
export function showIpv6Route(r) {
  const rows = routingTable6(r);
  const L = [`IPv6 Routing Table - default - ${rows.length + 1} entries`,
    'Codes: C - Connected, L - Local, S - Static, U - Per-user Static route', '       B - BGP, R - RIP, I1 - ISIS L1, I2 - ISIS L2',
    '       IA - ISIS interarea, IS - ISIS summary, D - EIGRP, EX - EIGRP external', '       ND - ND Default, NDp - ND Prefix, DCE - Destination, NDr - Redirect',
    '       O - OSPF Intra, OI - OSPF Inter, OE1 - OSPF ext 1, OE2 - OSPF ext 2', '       ON1 - OSPF NSSA ext 1, ON2 - OSPF NSSA ext 2'];
  for (const x of rows) {
    L.push(`${pad(x.code, 4)}${show6(x.net)}/${x.len} [${x.ad}/${x.metric}]`);
    if (x.code === 'C') L.push(`     via ${longIf(x.iface)}, directly connected`);
    else if (x.code === 'L') L.push(`     via ${longIf(x.iface)}, receive`);
    else for (const h of x.nh) L.push(`     via ${show6(h.ip)}, ${longIf(h.iface)}`);
  }
  L.push('L   FF00::/8 [0/0]', '     via Null0, receive');
  return L.join('\n');
}
export function showIpv6IntBrief(r) {
  const c = W.routers[r].running, L = [];
  for (const n of order(c)) {
    const s = ifStatus(r, n), a = addrs6(r, n);
    L.push(pad(longIf(n), 23) + `[${s.line}/${s.proto}]`);
    if (!a.length) L.push('    unassigned');
    else { for (const x of a.filter(x => x.ll)) L.push('    ' + show6(x.a)); for (const x of a.filter(x => !x.ll)) L.push('    ' + show6(x.a)); }
  }
  return L.join('\n');
}
export function showIpv6Protocols(r) {
  const c = W.routers[r].running, L = ['IPv6 Routing Protocol is "connected"', 'IPv6 Routing Protocol is "ND"'];
  if (c.ripng) {
    L.push(`IPv6 Routing Protocol is "rip ${c.ripng.name}"`, '  Interfaces:');
    for (const n of order(c)) if (c.ifaces[n].ripng === c.ripng.name) L.push('    ' + longIf(n));
    L.push('  Redistribution:', '    None');
  }
  if (c.ospf3) {
    const areas = [...new Set(Object.values(c.ifaces).filter(i => i.ospf3 && i.ospf3.pid === c.ospf3.pid).map(i => i.ospf3.area))];
    L.push(`IPv6 Routing Protocol is "ospf ${c.ospf3.pid}"`, `  Router ID ${rid3(r) || '0.0.0.0'}`, `  Number of areas: ${areas.length} normal, 0 stub, 0 nssa`);
    for (const a of areas) { L.push(`  Interfaces (Area ${a}):`); for (const n of order(c)) { const i = c.ifaces[n]; if (i.ospf3 && i.ospf3.pid === c.ospf3.pid && i.ospf3.area === a) L.push('    ' + longIf(n)); } }
    L.push('  Redistribution:', '    None');
  }
  return L.join('\n');
}
export function showIpv6Rip(r, what) {
  const c = W.routers[r].running; if (!c.ripng) return '';
  if (what === 'database') {
    const L = [`RIP process "${c.ripng.name}", local RIB`];
    for (const rt of [...W.ripng.routes[r].values()].sort((a, b) => (a.net < b.net ? -1 : 1))) {
      L.push(` ${show6(rt.net)}/${rt.len}, metric ${rt.metric}, installed`);
      for (const h of rt.nh) L.push(`     ${longIf(h.iface)}/${show6(h.ip)}, expires in ${180 - Math.min(179, (W.time - rt.t) + 8)} secs`);
    }
    return L.join('\n');
  }
  const L = [`RIP process "${c.ripng.name}", port 521, multicast-group FF02::9, pid 314`, '     Administrative distance is 120. Maximum paths is 16', '     Updates every 30 seconds, expire after 180',
    '     Holddown lasts 0 seconds, garbage collect after 120', '     Split horizon is on; poison reverse is off', '     Default routes are not generated',
    `     Periodic updates ${W.ripng.round}, trigger updates 0`, '  Interfaces:'];
  for (const n of order(c)) if (c.ifaces[n].ripng === c.ripng.name) L.push('    ' + longIf(n));
  L.push('  Redistribution:', '    None');
  return L.join('\n');
}
const NORID = pid => `% NETLAB: el proceso OSPFv3 ${pid} no tiene router ID y no está corriendo. En una red solo IPv6 hay que configurarlo: router-id 1.1.1.1`;
export function showIpv6Ospf(r) {
  const c = W.routers[r].running; if (!c.ospf3) return '';
  if (!rid3(r)) return NORID(c.ospf3.pid);
  const ifs = order(c).filter(n => c.ifaces[n].ospf3 && c.ifaces[n].ospf3.pid === c.ospf3.pid);
  const areas = [...new Set(ifs.map(n => c.ifaces[n].ospf3.area))];
  const L = [` Routing Process "ospfv3 ${c.ospf3.pid}" with ID ${rid3(r)}`, ' Event-log enabled, Maximum number of events: 1000, Mode: cyclic', ' Router is not originating router-LSAs with maximum metric',
    ' Initial SPF schedule delay 5000 msecs', ' Minimum hold time between two consecutive SPFs 10000 msecs', ' Maximum wait time between two consecutive SPFs 10000 msecs',
    ' Minimum LSA interval 5 secs', ' Minimum LSA arrival 1000 msecs', ' LSA group pacing timer 240 secs', ' Interface flood pacing timer 33 msecs', ' Retransmission pacing timer 66 msecs',
    ' Number of external LSA 0. Checksum Sum 0x000000', ` Number of areas in this router is ${areas.length}. ${areas.length} normal 0 stub 0 nssa`, ' Graceful restart helper support enabled', ' Reference bandwidth unit is 100 mbps', ' RFC1583 compatibility enabled'];
  for (const a of areas) L.push(`    Area ${a === '0' ? 'BACKBONE(0)' : a}`, `        Number of interfaces in this area is ${ifs.filter(n => c.ifaces[n].ospf3.area === a).length}`);
  return L.join('\n');
}
function adjOf(r, ifn) { return W.ospf3.adjs.find(a => (a.a === r && a.ai === ifn) || (a.b === r && a.bi === ifn)); }
export function showIpv6OspfNei(r) {
  const c = W.routers[r].running; if (!c.ospf3) return '';
  if (!rid3(r)) return NORID(c.ospf3.pid);
  const L = ['', `            OSPFv3 Router with ID (${rid3(r)}) (Process ID ${c.ospf3.pid})`, '', 'Neighbor ID     Pri   State           Dead Time   Interface ID    Interface'];
  for (const n of order(c)) {
    const a = adjOf(r, n); if (!a) continue;
    const nb = a.a === r ? a.b : a.a, nIf = a.a === r ? a.bi : a.ai;
    L.push(pad(rid3(nb), 16) + pad('1', 6) + pad(`FULL/${nb === a.dr ? 'DR' : 'BDR'}`, 16) + pad('00:00:3' + (W.time / 10 % 10), 12) + pad(ifId(nIf), 16) + longIf(n));
  }
  return L.join('\n');
}
export function showIpv6OspfIf(r, brief) {
  const c = W.routers[r].running; if (!c.ospf3) return '';
  const ifs = order(c).filter(n => c.ifaces[n].ospf3 && c.ifaces[n].ospf3.pid === c.ospf3.pid);
  if (brief) return ['Interface    PID   Area            Intf ID    Cost  State Nbrs F/C', ...ifs.map(n => { const a = adjOf(r, n), st = !ospf3On(r, n) ? 'DOWN' : a ? (a.dr === r ? 'DR' : 'BDR') : 'DR'; return pad(n.replace('G', 'Gi'), 13) + pad(c.ospf3.pid, 6) + pad(c.ifaces[n].ospf3.area, 16) + pad(ifId(n), 11) + pad(1, 6) + pad(st, 6) + (a ? '1/1' : '0/0'); })].join('\n');
  const L = [];
  for (const n of ifs) {
    const s = ifStatus(r, n), a = adjOf(r, n), ll = addrs6(r, n).find(x => x.ll), me = rid3(r);
    L.push(`${longIf(n)} is ${s.line}, line protocol is ${s.proto}`);
    if (!ll) continue;
    L.push(`  Link Local Address ${show6(ll.a)}, Interface ID ${ifId(n)}`, `  Area ${c.ifaces[n].ospf3.area}, Process ID ${c.ospf3.pid}, Instance ID 0, Router ID ${me || '0.0.0.0'}`, '  Network Type BROADCAST, Cost: 1');
    if (a) {
      const other = a.a === r ? a.b : a.a, oIf = a.a === r ? a.bi : a.ai, oll = addrs6(other, oIf).find(x => x.ll);
      const drIsMe = a.dr === r;
      L.push(`  Transmit Delay is 1 sec, State ${drIsMe ? 'DR' : 'BDR'}, Priority 1`,
        `  Designated Router (ID) ${rid3(a.dr)}, local address ${show6(drIsMe ? ll.a : oll.a)}`,
        `  Backup Designated router (ID) ${rid3(a.bdr)}, local address ${show6(drIsMe ? oll.a : ll.a)}`,
        '  Timer intervals configured, Hello 10, Dead 40, Wait 40, Retransmit 5', '  Neighbor Count is 1, Adjacent neighbor count is 1',
        `    Adjacent with neighbor ${rid3(other)}  ${other === a.dr ? '(Designated Router)' : '(Backup Designated Router)'}`);
    } else L.push(`  Transmit Delay is 1 sec, State ${ospf3On(r, n) ? 'DR' : 'DOWN'}, Priority 1`, '  No backup designated router on this network', '  Timer intervals configured, Hello 10, Dead 40, Wait 40, Retransmit 5', '  Neighbor Count is 0, Adjacent neighbor count is 0');
  }
  return L.join('\n');
}
export { ripngOn, hms };
