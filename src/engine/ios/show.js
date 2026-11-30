import { cableAt, ifStatus, ifUp, otherEnd } from '../cabling.js';
import { NOT_SIM, errOut, kw, parseIf } from './cli.js';
import { classfulLen, hms, ip2i, lenToMask, majorOf, pad } from '../ip.js';
import { ospfArea, ridOf } from '../ospf.js';
import { bgpRid, bgpTable } from '../bgp.js';
import { showIpv6IntBrief, showIpv6Ospf, showIpv6OspfIf, showIpv6OspfNei, showIpv6Protocols, showIpv6Rip, showIpv6Route } from './show6.js';
import { ripOn } from '../rip.js';
import { connected, lookup, routingTable } from '../routing.js';
import { PHYS, ROUTERS, SW, isLoop, longIf, ospfCost } from '../topology.js';
import { W, log } from '../world.js';

// ---- show commands ----
// Route age: the simulation jumps in 30 s rounds, so a freshly refreshed RIP route would always read 00:00:00.
// On a real router you look at it some seconds after the last update: show a stable 1–27 s offset,
// keyed by the neighbour that sent the update so its routes and «Last Update» agree.
export function ageOf(r, key, t, code) {
  const d = W.time - (t || 0);
  if (code !== 'R' || d >= 30) return hms(d);
  let h = 7; for (const ch of r + key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return hms(d + 1 + (h + W.time) % 27);
}
export function runningConfig(r, cfg) {
  const L = ['!', 'version 15.1', 'no service timestamps log datetime msec', 'no service timestamps debug datetime msec', 'no service password-encryption', '!', `hostname ${cfg.hostname}`, '!'];
  if (cfg.domainLookup === false) L.push('no ip domain-lookup', '!');
  if (cfg.v6routing) L.push('ipv6 unicast-routing', '!');
  const names = Object.keys(cfg.ifaces).sort((a, b) => (isLoop(a) === isLoop(b) ? (a < b ? -1 : 1) : isLoop(a) ? -1 : 1));
  for (const n of names) {
    const i = cfg.ifaces[n]; L.push(`interface ${longIf(n)}`);
    L.push(i.ip ? ` ip address ${i.ip} ${lenToMask(i.len)}` : ' no ip address');
    if (!isLoop(n)) L.push(' duplex auto', ' speed auto');
    if (i.v6on) L.push(' ipv6 enable');
    for (const x of i.v6 || []) L.push(` ipv6 address ${x.addr}/${x.len}`);
    if (i.ripng) L.push(` ipv6 rip ${i.ripng} enable`);
    if (i.ospf3) L.push(` ipv6 ospf ${i.ospf3.pid} area ${i.ospf3.area}`);
    if (i.noProxy) L.push(' no ip proxy-arp');
    if (i.shut) L.push(' shutdown');
    L.push('!');
  }
  if (cfg.rip) { L.push('router rip'); if (cfg.rip.version) L.push(` version ${cfg.rip.version}`); for (const n of cfg.rip.nets) L.push(` network ${n}`); if (cfg.rip.autoSummary === false) L.push(' no auto-summary'); L.push('!'); }
  if (cfg.ospf) { L.push(`router ospf ${cfg.ospf.pid}`); if (cfg.ospf.rid) L.push(` router-id ${cfg.ospf.rid}`); L.push(' log-adjacency-changes'); for (const n of cfg.ospf.nets) L.push(` network ${n.net} ${n.wild} area ${n.area}`); L.push('!'); }
  if (cfg.bgp) {
    L.push(`router bgp ${cfg.bgp.asn}`); if (cfg.bgp.rid) L.push(` bgp router-id ${cfg.bgp.rid}`); L.push(' bgp log-neighbor-changes');
    for (const n of cfg.bgp.nets) L.push(n.len === classfulLen(n.net) ? ` network ${n.net}` : ` network ${n.net} mask ${lenToMask(n.len)}`);
    for (const n of cfg.bgp.nbrs) L.push(` neighbor ${n.ip} remote-as ${n.as}`);
    L.push('!');
  }
  if (cfg.ripng) L.push(`ipv6 router rip ${cfg.ripng.name}`, '!');
  if (cfg.ospf3) { L.push(`ipv6 router ospf ${cfg.ospf3.pid}`); if (cfg.ospf3.rid) L.push(` router-id ${cfg.ospf3.rid}`); L.push(' log-adjacency-changes', '!'); }
  L.push('ip classless', '!', 'line con 0', '!', 'line aux 0', '!', 'line vty 0 4', ' login', '!', '!', 'end');
  return L.join('\n');
}
export function showRoute(r) {
  const rows = routingTable(r);
  const L = ['Codes: L - local, C - connected, S - static, R - RIP, M - mobile, B - BGP', '       D - EIGRP, EX - EIGRP external, O - OSPF, IA - OSPF inter area', '       N1 - OSPF NSSA external type 1, N2 - OSPF NSSA external type 2', '       E1 - OSPF external type 1, E2 - OSPF external type 2, E - EGP', '       i - IS-IS, L1 - IS-IS level-1, L2 - IS-IS level-2, ia - IS-IS inter area', '       * - candidate default, U - per-user static route, o - ODR', '       P - periodic downloaded static route', '', 'Gateway of last resort is not set', ''];
  const groups = new Map();
  for (const x of rows) { const m = majorOf(x.net); if (!groups.has(m)) groups.set(m, []); groups.get(m).push(x); }
  const line = (x, showLen, indent) => {
    const pre = (x.code + ' '.repeat(Math.max(1, 8 - x.code.length))) + (indent ? '   ' : '');
    const dst = showLen ? `${x.net}/${x.len}` : x.net;
    if (x.code === 'C' || x.code === 'L') return [`${pre}${dst} is directly connected, ${longIf(x.iface)}`];
    return x.nh.map((h, i) => (i === 0 ? `${pre}${dst} ` : ' '.repeat(pre.length + dst.length + 1)) + `[${x.ad}/${x.metric}] via ${h.ip}, ${ageOf(r, h.ip, x.t, x.code)}${x.code === 'B' ? '' : ', ' + longIf(h.iface)}`);
  };
  for (const [m, xs] of groups) {
    const cl = classfulLen(m);
    if (xs.length === 1 && xs[0].len === cl) { L.push(...line(xs[0], true, false)); continue; }
    const masks = new Set(xs.map(x => x.len));
    if (masks.size === 1) L.push(`     ${m}/${[...masks][0]} is subnetted, ${xs.length} subnets`);
    else L.push(`     ${m}/${cl} is variably subnetted, ${xs.length} subnets, ${masks.size} masks`);
    for (const x of xs) L.push(...line(x, masks.size > 1, true));
  }
  return L.join('\n');
}
export function showIpIntBrief(r) {
  const c = W.routers[r].running;
  const L = ['Interface              IP-Address      OK? Method Status                Protocol'];
  const names = Object.keys(c.ifaces).sort((a, b) => (isLoop(a) === isLoop(b) ? (a < b ? -1 : 1) : isLoop(a) ? 1 : -1));
  for (const n of names) { const i = c.ifaces[n], s = ifStatus(r, n); L.push(pad(longIf(n), 23) + pad(i.ip || 'unassigned', 16) + 'YES ' + pad(i.ip ? 'manual' : 'unset', 7) + pad(s.line, 22) + s.proto); }
  return L.join('\n');
}
export function showProtocols(r) {
  const c = W.routers[r].running, L = [];
  if (c.rip) {
    const v = c.rip.version;
    L.push('Routing Protocol is "rip"', '  Sending updates every 30 seconds', '  Invalid after 180 seconds, hold down 180, flushed after 240', `  Default version control: send version ${v || 1}, receive ${v ? 'version ' + v : 'any version'}`, '    Interface             Send  Recv  Triggered RIP  Key-chain');
    for (const n of Object.keys(c.ifaces)) if (ripOn(r, n)) L.push('    ' + pad(longIf(n), 22) + pad(v || 1, 6) + (v ? String(v) : '1 2'));
    L.push(`  Automatic network summarization is ${c.rip.autoSummary === false ? 'not ' : ''}in effect`, '  Maximum path: 4', '  Routing for Networks:');
    for (const n of c.rip.nets) L.push('\t' + n);
    L.push('  Routing Information Sources:', '\tGateway         Distance      Last Update');
    const src = new Map(); for (const rt of W.rip.routes[r].values()) for (const h of rt.nh) src.set(h.ip, Math.max(src.get(h.ip) || 0, rt.t || 0));
    for (const [ip, t] of src) L.push('\t' + pad(ip, 16) + pad(120, 14) + ageOf(r, ip, t, 'R'));
    L.push('  Distance: (default is 120)', '');
  }
  if (c.ospf) {
    const areas = [...new Set(Object.keys(c.ifaces).map(n => ospfArea(r, n)).filter(a => a != null))];
    L.push(`Routing Protocol is "ospf ${c.ospf.pid}"`, `  Router ID ${ridOf(r) || '(none)'}`);
    if (areas.length > 1 && areas.includes('0')) L.push('  It is an area border router');
    L.push(`  Number of areas in this router is ${areas.length}. ${areas.length} normal 0 stub 0 nssa`, '  Routing for Networks:');
    for (const n of c.ospf.nets) L.push(`    ${n.net} ${n.wild} area ${n.area}`);
    L.push('  Distance: (default is 110)', '');
  }
  if (c.bgp) {
    L.push(`Routing Protocol is "bgp ${c.bgp.asn}"`, '  Outgoing update filter list for all interfaces is not set', '  Incoming update filter list for all interfaces is not set',
      '  IGP synchronization is disabled', '  Automatic route summarization is disabled');
    if (c.bgp.nbrs.length) { L.push('  Neighbor(s):', '    Address          FiltIn FiltOut DistIn DistOut Weight RouteMap'); for (const n of c.bgp.nbrs) L.push('    ' + n.ip); }
    L.push('  Maximum path: 1', '  Routing Information Sources:', '    Gateway         Distance      Last Update');
    const src = new Map(); for (const x of routingTable(r)) if (x.code === 'B') for (const h of x.nh) src.set(h.ip, Math.max(src.get(h.ip) || 0, x.t || 0));
    for (const [ip, t] of src) L.push('    ' + pad(ip, 16) + String(20).padStart(8) + '      ' + hms(W.time - t));
    L.push('  Distance: external 20 internal 200 local 200', '');
  }
  return L.length ? L.join('\n') : '';
}
export function showOspfNei(r) {
  const O = W.ospf; if (!W.routers[r].running.ospf) return '';
  const L = ['', 'Neighbor ID     Pri   State           Dead Time   Address         Interface'];
  if (O.phase >= 1) for (const a of O.adjs) {
    if (a.a !== r && a.b !== r) continue;
    const nb = a.a === r ? a.b : a.a, nIf = a.a === r ? a.bi : a.ai, my = a.a === r ? a.ai : a.bi;
    const role = nb === a.dr ? 'DR' : 'BDR';
    const st = O.phase >= 3 ? 'FULL' : O.phase === 2 ? 'EXCHANGE' : '2WAY';
    L.push(pad(ridOf(nb), 16) + pad('1', 6) + pad(`${st}/${role}`, 16) + pad('00:00:3' + (W.time / 10 % 10), 12) + pad(W.routers[nb].running.ifaces[nIf].ip, 16) + longIf(my));
  }
  return L.join('\n');
}
export function macOf(r, ifn) { const n = ROUTERS.indexOf(r) * 16 + PHYS.indexOf(ifn) + 1; return `0001.6403.${(0xa800 + n).toString(16)}`; }
export function showIf(r, ifn) {
  const i = W.routers[r].running.ifaces[ifn], s = ifStatus(r, ifn), L = [];
  const tail = s.line === 'administratively down' ? ' (disabled)' : '';
  L.push(`${longIf(ifn)} is ${s.line}, line protocol is ${s.proto}${tail}`);
  if (isLoop(ifn)) { L.push('  Hardware is Loopback'); if (i.ip) L.push(`  Internet address is ${i.ip}/${i.len}`); L.push('  MTU 1514 bytes, BW 8000000 Kbit/sec, DLY 5000 usec,', '     reliability 255/255, txload 1/255, rxload 1/255', '  Encapsulation LOOPBACK, loopback not set'); return L.join('\n'); }
  L.push(`  Hardware is CN Gigabit Ethernet, address is ${macOf(r, ifn)} (bia ${macOf(r, ifn)})`);
  if (i.ip) L.push(`  Internet address is ${i.ip}/${i.len}`);
  // speed is negotiated with the other end: the 2960's FastEthernet ports only reach 100 Mb/s
  const c = cableAt(r, ifn), fast = s.proto === 'up' && c && otherEnd(c, r, ifn).dev === SW;
  L.push(`  MTU 1500 bytes, BW ${fast ? '100000' : '1000000'} Kbit/sec, DLY ${fast ? 100 : 10} usec,`, '     reliability 255/255, txload 1/255, rxload 1/255', '  Encapsulation ARPA, loopback not set', '  Keepalive set (10 sec)', `  ${s.proto === 'up' ? (fast ? 'Full Duplex, 100Mbps' : 'Full Duplex, 1Gbps') : 'Auto Duplex, Auto Speed'}, media type is RJ45`);
  return L.join('\n');
}
export function showRipDb(r) {
  const c = W.routers[r].running; if (!c.rip) return '';
  const L = [];
  const rows = [...connected(r).filter(x => x.code === 'C' && ripOn(r, x.iface)).map(x => ({ k: x.net + '/' + x.len, conn: x })), ...[...W.rip.routes[r].values()].filter(x => x.metric < 16).map(x => ({ k: x.net + '/' + x.len, rt: x }))];
  rows.sort((a, b) => ip2i(a.k.split('/')[0]) - ip2i(b.k.split('/')[0]));
  for (const x of rows) {
    if (x.conn) { L.push(`${pad(x.k, 18)} directly connected, ${longIf(x.conn.iface)}`); continue; }
    L.push(x.k); for (const h of x.rt.nh) L.push(`    [${x.rt.metric}] via ${h.ip}, ${ageOf(r, h.ip, x.rt.t, 'R')}, ${longIf(h.iface)}`);
  }
  return L.join('\n');
}
export function ospfIfRows(r) {
  const O = W.ospf, c = W.routers[r].running; if (!c.ospf) return [];
  return Object.keys(c.ifaces).filter(n => ospfArea(r, n) != null).map(n => {
    const i = c.ifaces[n], adj = O.phase >= 1 ? O.adjs.find(a => (a.a === r && a.ai === n) || (a.b === r && a.bi === n)) : null;
    const st = !ifUp(r, n) ? 'DOWN' : isLoop(n) ? 'LOOP' : adj ? (adj.dr === r ? 'DR' : 'BDR') : 'DR';
    return { n, i, area: ospfArea(r, n), cost: ospfCost(n), st, nbr: adj ? 1 : 0, full: adj && O.phase >= 3 ? 1 : 0, adj };
  });
}
export function showOspfIf(r, brief, only) {
  const c = W.routers[r].running; if (!c.ospf) return '';
  const rows = ospfIfRows(r);
  if (brief) return ['Interface    PID   Area            IP Address/Mask    Cost  State Nbrs F/C', ...rows.map(x => pad(x.n.replace('GigabitEthernet', 'Gi').replace('Loopback', 'Lo'), 13) + pad(c.ospf.pid, 6) + pad(x.area, 16) + pad(`${x.i.ip}/${x.i.len}`, 19) + pad(x.cost, 6) + pad(x.st, 6) + `${x.full}/${x.nbr}`)].join('\n');
  const L = [];
  for (const x of rows.filter(x => !only || x.n === only)) {
    const s = ifStatus(r, x.n);
    L.push(`${longIf(x.n)} is ${s.line}, line protocol is ${s.proto}`, `  Internet address is ${x.i.ip}/${x.i.len}, Area ${x.area}`, `  Process ID ${c.ospf.pid}, Router ID ${ridOf(r) || '0.0.0.0'}, Network Type ${isLoop(x.n) ? 'LOOPBACK' : 'BROADCAST'}, Cost: ${x.cost}`);
    if (isLoop(x.n)) { L.push('  Loopback interface is treated as a stub Host'); continue; }
    if (x.adj) { const drIf = x.adj.dr === x.adj.a ? x.adj.ai : x.adj.bi, bdr = x.adj.bdr, bdrIf = bdr === x.adj.a ? x.adj.ai : x.adj.bi; L.push(`  Transmit Delay is 1 sec, State ${x.st}, Priority 1`, `  Designated Router (ID) ${ridOf(x.adj.dr)}, Interface address ${W.routers[x.adj.dr].running.ifaces[drIf].ip}`, `  Backup Designated Router (ID) ${ridOf(bdr)}, Interface address ${W.routers[bdr].running.ifaces[bdrIf].ip}`); }
    else L.push(`  Transmit Delay is 1 sec, State ${x.st}, Priority 1`, `  Designated Router (ID) ${ridOf(r) || '0.0.0.0'}, Interface address ${x.i.ip}`, '  No backup designated router on this network');
    L.push('  Timer intervals configured, Hello 10, Dead 40, Wait 40, Retransmit 5', `  Neighbor Count is ${x.nbr}, Adjacent neighbor count is ${x.full}`);
  }
  return L.join('\n');
}
// show ip arp / show arp: the router's own addresses (age «-») and what it learned (age in minutes).
export function showArp(r) {
  const c = W.routers[r].running, rows = [];
  for (const [n, i] of Object.entries(c.ifaces)) if (i.ip && !isLoop(n) && ifUp(r, n)) rows.push([i.ip, '-', macOf(r, n), n]);
  for (const [k, mac] of Object.entries(W.arp[r] || {})) { const [n, ip] = k.split('|'); if (c.ifaces[n] && ifUp(r, n) && !rows.some(x => x[0] === ip)) rows.push([ip, '0', mac, n]); }
  rows.sort((a, b) => ip2i(a[0]) - ip2i(b[0]));
  return ['Protocol  Address          Age (min)  Hardware Addr   Type   Interface', ...rows.map(([ip, age, mac, n]) => `Internet  ${pad(ip, 16)}${age.padStart(6)}     ${pad(mac, 16)}ARPA   ${longIf(n)}`)].join('\n');
}
export function showCmd(r, t, line, priv) {
  const k = kw(t[0], ['running-config', 'startup-config', 'ip', 'ipv6', 'interfaces', 'version', 'arp', 'protocols', 'history', 'clock', 'flash:', 'controllers']);
  if (k.err) return errOut(k.err, line, 1);
  if (k.v === 'arp') return showArp(r);
  if (k.v === 'history') return (W.routers[r].sess.hist || []).map(x => '  ' + x).join('\n');
  if (k.v === 'interfaces') {
    if (!t[1]) return Object.keys(W.routers[r].running.ifaces).sort().map(n => showIf(r, n)).join('\n');
    const p = parseIf(t.slice(1)); if (p.err || !W.routers[r].running.ifaces[p.n]) return errOut('invalid', line, 2); return showIf(r, p.n);
  }
  if (k.v === 'version') return `Cisco IOS Software, C2900 Software (C2900-UNIVERSALK9-M), Version 15.1(4)M4, RELEASE SOFTWARE (fc2)\nTechnical Support: http://www.cisco.com/techsupport\n\nROM: System Bootstrap, Version 15.1(4)M4, RELEASE SOFTWARE (fc1)\n\n${W.routers[r].running.hostname} uptime is ${Math.floor(W.time / 60)} minutes\nSystem image file is "flash0:c2900-universalk9-mz.SPA.151-4.M4.bin"\n\nCisco CISCO2911/K9 (revision 1.0) with 491520K/32768K bytes of memory.\n3 Gigabit Ethernet interfaces\nDRAM configuration is 64 bits wide with parity disabled.\n255K bytes of non-volatile configuration memory.\n\nConfiguration register is 0x2102`;
  if (k.v === 'flash:') return `Directory of flash0:/\n\n    1  -rw-    68831808          <no date>  c2900-universalk9-mz.SPA.151-4.M4.bin\n\n255744000 bytes total (186912192 bytes free)`;
  if (k.v === 'controllers') return NOT_SIM + ' (en una interfaz serial indica si el extremo es DCE o DTE; en esta topología no hay seriales)';
  if (k.v === 'clock') return `*${hms(W.time)}.000 UTC Mon Mar 1 1993`;
  if ((k.v === 'running-config' || k.v === 'startup-config') && !priv) return errOut('invalid', line);
  if (k.v === 'running-config') { const body = runningConfig(r, W.routers[r].running); return `Building configuration...\n\nCurrent configuration : ${body.length} bytes\n${body}`; }
  if (k.v === 'startup-config') { const s = W.routers[r].startup; if (!s) return 'startup-config is not present'; const body = runningConfig(r, s); return `Using ${body.length} bytes\n${body}`; }
  if (k.v === 'protocols') return showProtocols(r);
  if (k.v === 'ipv6') {
    const k2 = kw(t[1], ['route', 'interface', 'protocols', 'rip', 'ospf', 'neighbors']); if (k2.err) return errOut(k2.err, line, 2);
    if (k2.v === 'route') return showIpv6Route(r);
    if (k2.v === 'protocols') return showIpv6Protocols(r);
    if (k2.v === 'interface') { if (!t[2]) return NOT_SIM + ' (usa show ipv6 interface brief)'; const k3 = kw(t[2], ['brief']); if (k3.err) return NOT_SIM + ' (usa show ipv6 interface brief)'; return showIpv6IntBrief(r); }
    if (k2.v === 'rip') { const c = W.routers[r].running; if (!c.ripng) return ''; if (!t[2]) return showIpv6Rip(r); if (!kw(t[2], ['database']).err) return showIpv6Rip(r, 'database'); if (t[2] === c.ripng.name) return showIpv6Rip(r); return errOut('invalid', line, 3); }
    if (k2.v === 'ospf') { if (!t[2]) return showIpv6Ospf(r); const k3 = kw(t[2], ['neighbor', 'interface', 'database']); if (k3.err) return errOut(k3.err, line, 3); if (k3.v === 'neighbor') return showIpv6OspfNei(r); if (k3.v === 'interface') return showIpv6OspfIf(r, !!t[3] && !kw(t[3], ['brief']).err); return NOT_SIM; }
    return NOT_SIM;
  }
  if (k.v === 'ip') {
    const k2 = kw(t[1], ['route', 'interface', 'protocols', 'ospf', 'rip', 'bgp', 'arp']);
    if (k2.err) return errOut(k2.err, line, 2);
    if (k2.v === 'arp') return showArp(r);
    if (k2.v === 'bgp') { if (!W.routers[r].running.bgp) return '% BGP not active'; if (!t[2]) return showBgp(r); const k3 = kw(t[2], ['summary', 'neighbors']); if (k3.err) return errOut(k3.err, line, 3); if (k3.v === 'summary') return showBgpSum(r); return NOT_SIM + ' (usa show ip bgp summary)'; }
    if (k2.v === 'rip') { const k3 = kw(t[2], ['database']); if (k3.err) return k3.err === 'incomplete' ? '% Incomplete command.' : errOut(k3.err, line, 3); return showRipDb(r); }
    if (k2.v === 'route') return showRoute(r);
    if (k2.v === 'protocols') return showProtocols(r);
    if (k2.v === 'interface') { const k3 = kw(t[2], ['brief']); if (k3.err) return k3.err === 'incomplete' ? NOT_SIM + ' (usa show ip interface brief)' : errOut(k3.err, line); return showIpIntBrief(r); }
    if (k2.v === 'ospf') { const k3 = kw(t[2], ['neighbor', 'database', 'interface']); if (k3.err) return errOut(k3.err, line); if (k3.v === 'neighbor') return showOspfNei(r); if (k3.v === 'interface') { if (t[3] && !kw(t[3], ['brief']).err) return showOspfIf(r, true); const p = t[3] ? parseIf(t.slice(3)) : null; if (p && p.err) return errOut('invalid', line, 4); return showOspfIf(r, false, p && p.n); } return NOT_SIM + ' (mira la pestaña Protocolo)'; }
    return NOT_SIM + ' (mira la pestaña Protocolo)';
  }
  return NOT_SIM;
}

// ---- BGP (Guía 5) ----
const bgpNet = (net, len) => len === classfulLen(net) ? net : `${net}/${len}`;
export function showBgp(r) {
  const c = W.routers[r].running.bgp, ver = (W.bgp.version[r] || 1);
  const L = [`BGP table version is ${ver}, local router ID is ${bgpRid(r) || '0.0.0.0'}`,
    'Status codes: s suppressed, d damped, h history, * valid, > best, i - internal,', '              r RIB-failure, S Stale',
    'Origin codes: i - IGP, e - EGP, ? - incomplete', '', '   Network          Next Hop            Metric LocPrf Weight Path'];
  const conn = new Set(connected(r).map(x => x.net + '/' + x.len));
  for (const { paths, best } of bgpTable(r)) {
    const ordered = [best, ...paths.filter(p => p !== best)];
    ordered.forEach((p, i) => {
      const rib = p === best && !p.local && conn.has(p.net + '/' + p.len) ? 'r' : '*';
      const st = (rib + (p === best ? '>' : ' ') + (p.ibgp ? 'i' : ' '));
      const net = i === 0 ? bgpNet(p.net, p.len) : '';
      L.push(st + pad(net, 17) + pad(p.nh, 16) + String(p.med ?? '').padStart(10) + String(p.lp ?? '').padStart(7) + String(p.weight).padStart(7) + ' ' + [...p.path, 'i'].join(' '));
    });
  }
  return L.join('\n');
}
export function showBgpSum(r) {
  const c = W.routers[r].running.bgp, ver = (W.bgp.version[r] || 1), tbl = bgpTable(r);
  const nets = tbl.length, paths = tbl.reduce((a, x) => a + x.paths.length, 0);
  const L = [`BGP router identifier ${bgpRid(r) || '0.0.0.0'}, local AS number ${c.asn}`, `BGP table version is ${ver}, main routing table version ${ver}`];
  if (nets) L.push(`${nets} network entries using ${nets * 144} bytes of memory`, `${paths} path entries using ${paths * 80} bytes of memory`,
    `${nets}/${nets} BGP path/bestpath attribute entries using ${nets * 132} bytes of memory`,
    `${Math.max(1, new Set(tbl.map(x => x.best.path.join(' '))).size - 1)} BGP AS-PATH entries using ${24 * Math.max(1, new Set(tbl.map(x => x.best.path.join(' '))).size - 1)} bytes of memory`,
    '0 BGP route-map cache entries using 0 bytes of memory', '0 BGP filter-list cache entries using 0 bytes of memory',
    `BGP using ${nets * 276 + paths * 80 + 24} total bytes of memory`, `BGP activity ${nets}/0 prefixes, ${paths}/0 paths, scan interval 60 secs`);
  if (!c.nbrs.length) return L.join('\n');
  L.push('', 'Neighbor        V           AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd');
  for (const n of c.nbrs) {
    const s = W.bgp.sess[r + '|' + n.ip] || { st: 'Idle', since: 0, rcvd: 0, sent: 0, up: false };
    const pfx = (W.bgp.adjIn[r] || {})[n.ip] || [];
    const updown = s.up || s.st === 'Established' ? hms(W.time - s.since) : 'never';
    L.push(pad(n.ip, 16) + '4' + String(n.as).padStart(13) + String(s.rcvd + (s.up ? 4 : 0)).padStart(8) + String(s.sent + (s.up ? 4 : 0)).padStart(8) + String(s.st === 'Established' ? ver : 0).padStart(9) + '    0    0 ' + pad(updown, 9) + (s.st === 'Established' ? String(pfx.length).padStart(8) : s.st));
  }
  return L.join('\n');
}
