// Engine tests: run with `npm test` (node:test, no browser needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as NET from '../src/engine/index.js';

const X = 2, Y = 3;
const E = () => NET.expected(X, Y);
// let protocols converge, and at least 30 s pass so freshly plugged switch ports leave STP listening/learning
const converge = () => { const t = NET.W.time + 30; for (let i = 0; i < 40 && (NET.busy() || NET.W.time < t); i++) NET.tick(); };
const ping12 = () => { NET.hostPing('PC1', E().PC2.ip); return NET.hostPing('PC1', E().PC2.ip).ok; };
const allRoutes = () => NET.ROUTERS.every(r => NET.routingTable(r).filter(x => x.code !== 'L').length >= 6);
const ios = (r, cmds) => { let o = ''; for (const c of ['', ...cmds]) o = NET.cli(r, c); return o; };

test('addressing: YX is group digits followed by section digits', () => {
  assert.equal(E().PC1.ip, '192.168.30.32');
  assert.equal(E().R2['G0/0'][0], '192.168.10.4');
  assert.equal(E().R3['Loopback3'][0], '172.17.2.3');
});

test('guided lab: R1 keeps the previous group config (version 2) in NVRAM', () => {
  NET.init(X, Y);
  assert.equal(NET.W.routers.R1.running.rip.version, 2);
  assert.ok(NET.W.routers.R1.startup);
});

test('full lab typed through the console converges with RIPv1 and pings end to end', () => {
  NET.init(X, Y);
  const e = E();
  for (const [a, ap, b, bp] of e.cabling) assert.ok(NET.addCable('utp', { dev: a, port: ap }, { dev: b, port: bp }).ok);
  for (const r of NET.ROUTERS) {
    const cmds = ['no', 'enable', 'conf t', 'no router rip', `hostname ${r}`];
    for (const [ifn, [ip, len]] of Object.entries(e[r])) cmds.push(`interface ${ifn}`, `ip address ${ip} ${NET.util.lenToMask(len)}`, 'no shutdown', 'exit');
    if (r === 'R1') cmds.push('interface g0/2', 'no ip address', 'shutdown', 'exit');
    cmds.push('router rip', 'version 1', ...[...new Set(Object.values(e[r]).map(([ip]) => NET.util.majorOf(ip)))].map(n => `network ${n}`), 'end');
    if (r === 'R1') { NET.cli(r, ''); NET.cli(r, 'enable'); NET.cli(r, 'conf t'); for (const c of cmds.slice(2)) NET.cli(r, c); }
    else ios(r, cmds);
  }
  NET.setHost('PC1', e.PC1.ip, '255.255.255.0', e.PC1.gw);
  NET.setHost('PC2', e.PC2.ip, '255.255.255.0', e.PC2.gw);
  converge();
  assert.ok(allRoutes(), 'every router knows all 6 networks');
  const r1 = NET.routingTable('R1').find(x => x.net === '192.168.30.0');
  assert.equal(r1.code, 'R'); assert.equal(r1.metric, 1);
  const first = NET.hostPing('PC1', e.PC2.ip);
  assert.ok(first.ok >= 1);
  assert.match(NET.hostPing('PC1', e.PC2.ip).text, /TTL=125/);
});

test('IOS drops the packet that triggers ARP (.!!!!)', () => {
  NET.init(X, Y); NET.buildBroken('rip', 0, 1);
  // far interface on a cold lab: R2 and then R1 each resolve ARP and drop one packet
  assert.match(ios('R2', ['enable', `ping ${E().R3['G0/1'][0]}`]), /\n\.\.!!!\n/);
  // the ARP entries are now cached: nothing is lost
  assert.match(NET.cli('R2', `ping ${E().R3['G0/1'][0]}`), /\n!!!!!\n/);
  // a new neighbour (R2 → R1 already cached): direct ping to R1 is clean too
  NET.init(X, Y); NET.buildBroken('rip', 0, 1);
  assert.match(ios('R3', ['enable', `ping ${E().R1['G0/1'][0]}`]), /\n\.!!!!\n/);
});

test('typo in EXEC mode hangs on Translating until no ip domain-lookup', () => {
  NET.init(X, Y); NET.buildBroken('rip', 0, 1);
  assert.match(ios('R1', ['enable', 'shwo']), /Translating "shwo"\.\.\.domain server/);
  assert.equal(NET.W.routers.R1.sess.pending, 'translating');
  NET.cli('R1', '');
  ios('R1', ['conf t', 'no ip domain-lookup', 'end']);
  assert.match(NET.cli('R1', 'shwo'), /Unknown command or computer name/);
  assert.match(NET.cli('R1', 'show run'), /no ip domain-lookup/);
});

test('debug ip rip shows the version mismatch', () => {
  let seed = 1;
  for (; seed < 500; seed++) { NET.init(X, Y); const f = NET.buildBroken('rip', 1, seed).faults[0]; if (f.kind === 'ver' && f.r === 'R1') break; }
  ios('R1', ['enable', 'debug ip rip']);
  NET.W.consoleOut = []; NET.tick(); NET.tick(); NET.tick();
  assert.ok(NET.W.consoleOut.some(m => m.r === 'R1' && /ignored v1 packet .* \(illegal version\)/.test(m.text)));
});

test('OSPF: loopbacks are advertised as /32 and RID prefers the loopback', () => {
  NET.init(X, Y); NET.buildBroken('ospf', 0, 1);
  assert.equal(NET.ridOf('R2'), E().R2.Loopback2[0]);
  assert.ok(NET.routingTable('R1').some(x => x.code === 'O' && x.net === E().R2.Loopback2[0] && x.len === 32));
  assert.match(ios('R1', ['enable', 'show ip ospf neighbor']), /FULL/);
});

test('tracert from PC-1 lists the three routers and ends at PC-2', () => {
  NET.init(X, Y); NET.buildBroken('rip', 0, 1);
  const t = NET.hostTrace('PC1', E().PC2.ip);
  assert.match(t, /192\.168\.30\.1/); assert.match(t, /Traza completa/);
  assert.ok(t.includes(E().PC2.ip));
});

// ---- broken cage: every fault kind must break something, and be repairable with the real commands
function repair(f, proto) {
  const e = E(), W = NET.W, u = NET.util;
  if (f.kind === 'jack' || f.kind === 'vlan') {
    const c = W.cables.find(c => [c.a, c.b].some(x => x.dev === 'PATCH' && (x.port === f.wrong || x.port === f.jack)));
    NET.removeCable(c.id);
    const l = e.cabling.find(x => x[2] === 'PATCH' && x[3] === f.jack);
    assert.ok(NET.addCable('straight', { dev: l[0], port: l[1] }, { dev: l[2], port: l[3] }).ok);
    return;
  }
  if (f.kind === 'port') {
    const c = W.cables.find(c => [c.a, c.b].some(x => x.dev === f.r && (x.port === f.wrong || x.port === f.ifn)));
    NET.removeCable(c.id);
    const l = e.cabling.find(x => (x[0] === f.r && x[1] === f.ifn) || (x[2] === f.r && x[3] === f.ifn));
    NET.addCable('utp', { dev: l[0], port: l[1] }, { dev: l[2], port: l[3] });
    return;
  }
  if (f.kind === 'pc') { NET.setHost(f.h, e[f.h].ip, '255.255.255.0', e[f.h].gw); return; }
  const r = f.r, cmds = ['enable', 'conf t'];
  if (f.kind === 'shut') cmds.push(`int ${f.ifn}`, 'no shut');
  if (f.kind === 'ifip') cmds.push(`int ${f.ifn}`, `ip address ${e[r][f.ifn][0]} 255.255.255.0`);
  if (f.kind === 'net') { const [ip, len] = e[r][f.ifn]; cmds.push(...(proto === 'rip' ? ['router rip', `network ${u.majorOf(ip)}`] : ['router ospf 1', `network ${u.netStr(ip, len)} ${u.wildOf(len)} area 0`])); }
  if (f.kind === 'ver') cmds.push('router rip', 'version 1');
  if (f.kind === 'wild') { const [ip, len] = e[r][f.ifn]; cmds.push('router ospf 1', `no network 0.0.0.0 ${u.lenToMask(len)} area 0`, `network ${u.netStr(ip, len)} ${u.wildOf(len)} area 0`); }
  if (f.kind === 'area') { cmds.push('router ospf 1'); for (const n of [...W.routers[r].running.ospf.nets]) cmds.push(`no network ${n.net} ${n.wild} area 1`, `network ${n.net} ${n.wild} area 0`); }
  ios(r, [...cmds, 'end']);
}
for (const proto of ['rip', 'ospf']) {
  test(`broken cage (${proto}): each fault kind breaks the lab and the real fix repairs it`, () => {
    const seen = new Set();
    for (let seed = 1; seed < 400; seed++) {
      NET.init(X, Y);
      const f = NET.buildBroken(proto, 1, seed).faults[0];
      const key = `${f.kind}:${f.variant || ''}:${f.ifn || f.h || f.r}`;
      if (seen.has(key)) continue; seen.add(key);
      assert.equal(NET.challengeStatus()[0].fixed, false, key);
      assert.ok(!(ping12() && allRoutes()), `${key} should break e2e ping or a route`);
      repair(f, proto); converge();
      assert.equal(NET.challengeStatus()[0].fixed, true, `${key} fixed`);
      assert.ok(ping12() && allRoutes(), `${key} restores the lab`);
    }
    const kinds = new Set([...seen].map(k => k.split(':')[0]));
    assert.ok(kinds.size >= 7, `covered kinds: ${[...kinds]}`);
  });
}

test('same code, same faults', () => {
  NET.init(X, Y); const a = JSON.stringify(NET.buildBroken('ospf', 3, 4821).faults);
  NET.init(X, Y); const b = JSON.stringify(NET.buildBroken('ospf', 3, 4821).faults);
  assert.equal(a, b);
});

// ---------------------------------------------------------------- QA round 1 regressions
const lab = (proto = 'rip') => { NET.init(X, Y); NET.buildBroken(proto, 0, 1); };

test('router pings its own interface address without crashing (BUG-04)', () => {
  lab();
  assert.match(ios('R2', ['enable', `ping ${E().R2['G0/1'][0]}`]), /!!!!!/);
  assert.match(NET.cli('R2', `ping ${E().R2['Loopback2'][0]}`), /Success rate is 100 percent/);
});

test('proxy ARP: a PC with a /16 mask still reaches the other LAN (BUG-15)', () => {
  lab(); const e = E();
  NET.setHost('PC1', e.PC1.ip, '255.255.0.0', e.PC1.gw);
  ping12(); assert.ok(ping12() > 0);
  // and "no ip proxy-arp" on R2's LAN interface breaks it
  ios('R2', ['enable', 'conf t', 'int g0/1', 'no ip proxy-arp', 'end']);
  NET.setHost('PC1', e.PC1.ip, '255.255.0.0', e.PC1.gw);
  assert.equal(ping12(), 0);
});

test('Windows: ping output format, own IP, loopback, no gateway (BUG-17/18)', () => {
  lab(); const e = E();
  const t = NET.hostPing('PC1', e.PC1.gw).text;
  assert.match(t, /bytes=32 tiempo=1ms TTL=255/);
  assert.match(t, /Paquetes: enviados = 4, recibidos = 4, perdidos = 0\n    \(0% perdidos\),/);
  assert.match(NET.hostPing('PC1', e.PC1.ip).text, /tiempo<1m TTL=128/);
  assert.match(NET.hostPing('PC1', '127.0.0.1').text, /recibidos = 4/);
  NET.setHost('PC1', e.PC1.ip, '255.255.255.0', '');
  const g = NET.hostPing('PC1', e.PC2.ip);
  assert.equal((g.text.match(/PING: error en la transmisión\. Error general\./g) || []).length, 4);
});

test('duplicate IP: PC with its gateway address is flagged and cannot ping (BUG-16, BUG-13)', () => {
  lab(); const e = E();
  NET.W.consoleOut = [];
  const r = NET.setHost('PC1', e.PC1.gw, '255.255.255.0', e.PC1.gw);
  assert.ok(r.dup);
  assert.ok(NET.W.consoleOut.some(m => m.r === 'R2' && /%IP-4-DUPADDR: Duplicate address/.test(m.text)));
  assert.equal(NET.hostPing('PC1', e.PC2.ip).ok, 0);
});

test('RIP rejects "network <net> <mask>" (BUG-08)', () => {
  lab();
  const o = ios('R2', ['enable', 'conf t', 'router rip', 'network 192.168.99.0 255.255.255.0']);
  assert.match(o, /% Invalid input detected at '\^' marker\./);
  assert.ok(!NET.W.routers.R2.running.rip.nets.includes('192.168.99.0'));
});

test('context help follows the words before "?" (BUG-09)', () => {
  lab();
  const o = ios('R2', ['enable', 'show ?']);
  assert.match(o, /running-config/); assert.match(o, /\bip\b/); assert.doesNotMatch(o, /configure/);
  assert.match(NET.cli('R2', 'sh ip ?'), /route\s+IP routing table/);
  assert.match(NET.cli('R2', 'sh?'), /^show/m);
  assert.equal(NET.W.routers.R2.sess.refill, 'sh');
  NET.cli('R2', 'conf t'); NET.cli('R2', 'int g0/0');
  assert.match(NET.cli('R2', 'ip ?'), /address\s+Set the IP address of an interface/);
  assert.match(NET.cli('R2', 'ip address ?'), /A\.B\.C\.D/);
});

test('Ctrl+Z leaves config mode; show pipes; terminal history size (BUG-06/10/11)', () => {
  lab();
  ios('R2', ['enable', 'conf t', 'int g0/0']);
  assert.match(NET.cli('R2', '^Z'), /R2#$/);
  const inc = NET.cli('R2', 'show run | include hostname');
  assert.match(inc, /^hostname R2$/m); assert.doesNotMatch(inc, /interface/);
  assert.match(NET.cli('R2', 'show run | section router'), /router rip\n version 1\n network/);
  assert.match(NET.cli('R2', 'terminal history size 20'), /R2#$/);
  assert.equal(NET.W.routers.R2.sess.histSize, 20);
});

test('show ip protocols counts OSPF areas (BUG-12)', () => {
  lab('ospf');
  ios('R3', ['enable', 'conf t', 'router ospf 1', `network ${E().R3['G0/1'][0]} 0.0.0.0 area 1`, 'end']);
  const o = NET.cli('R3', 'show ip protocols');
  assert.match(o, /Number of areas in this router is 2/); assert.match(o, /area border router/);
});

test('every NET.x the UI calls is exported by the engine (BUG-31)', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../src/', import.meta.url);
  const files = ['ui', 'scene'].flatMap(d => readdirSync(new URL(d + '/', dir)).map(f => new URL(d + '/' + f, dir)));
  const used = new Set(files.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/\bNET\.(\w+)/g)].map(m => m[1])));
  const missing = [...used].filter(n => !(n in NET));
  assert.deepEqual(missing, []);
});

test('round 2: Ctrl+Z in EXEC is silent; route ages match per neighbour; ping times agree', () => {
  lab();
  ios('R2', ['enable']);
  NET.cli('R2', '^Z');
  assert.doesNotMatch(NET.cli('R2', 'show history'), /\^Z/);
  const ages = [...NET.cli('R2', 'show ip route').matchAll(/via (\S+), (\d\d:\d\d:\d\d)/g)];
  const byNh = {}; for (const [, nh, a] of ages) (byNh[nh] = byNh[nh] || new Set()).add(a);
  for (const s of Object.values(byNh)) assert.equal(s.size, 1);
  const t = NET.hostPing('PC1', E().PC1.gw).text;
  assert.match(t, /Mínimo = 1ms, Máximo = 1ms, Media = 1ms/);
});

// ---------------------------------------------------------------- Topología 3: BGP (Guía 5)
const E3 = () => NET.expected(X, Y, 't3');
const mask = l => NET.util.lenToMask(l);
function bgpLab({ skip = {} } = {}) {
  NET.init(X, Y, 't3'); const e = E3();
  for (const [a, ap, b, bp] of e.cabling) assert.ok(NET.addCable('utp', { dev: a, port: ap }, { dev: b, port: bp }).ok);
  const peers = { R1: [['R2', 'G0/0']], R2: [['R1', 'G0/1'], ['R3', 'G0/0']], R3: [['R2', 'G0/1']] };
  for (const r of NET.ROUTERS) {
    const cmds = ['no', 'enable', 'conf t', 'no router rip', `hostname ${r}`];
    for (const ifn of ['G0/0', 'G0/1', 'G0/2']) {
      if (e[r][ifn]) cmds.push(`interface ${ifn}`, `ip address ${e[r][ifn][0]} ${mask(e[r][ifn][1])}`, 'no shutdown', 'exit');
      else cmds.push(`interface ${ifn}`, 'no ip address', 'shutdown', 'exit');
    }
    cmds.push(`router bgp ${e.asn[r]}`);
    for (const [p, pi] of peers[r]) cmds.push(`neighbor ${skip.badNbr === r ? '192.168.99.9' : e[p][pi][0]} remote-as ${skip.badAs === r ? 999 : e.asn[p]}`);
    for (const [ifn, [ip, len]] of Object.entries(e[r])) if (!(skip.net && skip.net[0] === r && skip.net[1] === ifn)) cmds.push(`network ${NET.util.netStr(ip, len)} mask ${skip.badMask === r ? '255.255.0.0' : mask(len)}`);
    cmds.push('end');
    if (r === 'R1') { NET.cli(r, ''); NET.cli(r, 'enable'); NET.cli(r, 'conf t'); for (const c of cmds.slice(2)) NET.cli(r, c); } else ios(r, cmds);
  }
  for (const h of e.pcs) NET.setHost(h, e[h].ip, '255.255.255.0', e[h].gw);
  converge();
  return e;
}
const ping = (a, b) => { NET.hostPing(a, E3()[b].ip); return NET.hostPing(a, E3()[b].ip).ok; };

test('Topology 3 addressing follows the hoja de ruta example (Sección 5, Grupo 1)', () => {
  const e = NET.expected(5, 1, 't3');
  assert.equal(e.R1['G0/1'][0], '192.168.30.6');
  assert.equal(e.R2['G0/0'][0], '192.168.30.15');
  assert.equal(e.PC0.ip, '192.168.10.6');
  assert.deepEqual(e.pcs, ['PC0', 'PC1', 'PC2']);
});

test('BGP lab: sessions Established, AS_PATH «200 300» on R1, B [20/0] routes, 3 PCs reach each other', () => {
  const e = bgpLab();
  assert.match(NET.cli('R1', 'show ip bgp summary'), new RegExp(`${e.R2['G0/0'][0].replace(/\./g, '\\.')}\\s+4\\s+200\\s.*\\s+\\d+$`, 'm'));
  const t = NET.cli('R1', 'show ip bgp');
  assert.match(t, /\*> 192\.168\.50\.0\s+192\.168\.30\.\d+.*\s200 300 i/);
  assert.match(NET.cli('R1', 'show ip route'), /B\s+192\.168\.50\.0\/24 \[20\/0\] via 192\.168\.30\.\d+, \d\d:\d\d:\d\d\n/);
  assert.match(NET.cli('R1', 'show ip protocols'), /Routing Protocol is "bgp 100"/);
  assert.match(NET.cli('R1', 'show running-config'), /router bgp 100\n bgp log-neighbor-changes\n network 192\.168\.10\.0\n/);
  for (const [a, b] of [['PC0', 'PC2'], ['PC0', 'PC1'], ['PC1', 'PC2'], ['PC2', 'PC0']]) assert.ok(ping(a, b) > 0, `${a} → ${b}`);
  assert.match(NET.hostPing('PC0', e.PC2.ip).text, /TTL=125/);
});

test('BGP: loop prevention — R1 never installs its own networks learned back through AS 200', () => {
  bgpLab();
  const t = NET.cli('R1', 'show ip bgp');
  assert.doesNotMatch(t, /200 100 i/);
  assert.ok(NET.W.log.some(l => /prevención de bucles/.test(l.msg)));
});

test('BGP frequent errors (Guía 5): wrong remote-as, wrong neighbor IP, missing network, wrong mask', () => {
  // wrong remote-as on R1: NOTIFICATION, the session stays down, R1 learns nothing
  let e = bgpLab({ skip: { badAs: 'R1' } });
  assert.match(NET.cli('R1', 'show ip bgp summary'), /Idle$/m);
  assert.equal(ping('PC0', 'PC2'), 0);
  // wrong neighbor address on R3
  e = bgpLab({ skip: { badNbr: 'R3' } });
  assert.match(NET.cli('R3', 'show ip bgp summary'), /192\.168\.99\.9 .*Idle$/m);
  // R3 does not announce its LAN: sessions up, but PC-2 is unreachable
  e = bgpLab({ skip: { net: ['R3', 'G0/1'] } });
  assert.match(NET.cli('R1', 'show ip bgp summary'), /\s+\d+$/m);
  assert.equal(ping('PC0', 'PC2'), 0);
  assert.ok(ping('PC0', 'PC1') > 0);
  // network with a mask that does not match the routing table is not announced
  e = bgpLab({ skip: { badMask: 'R2' } });
  assert.doesNotMatch(NET.cli('R1', 'show ip bgp'), /192\.168\.60\.0/);
});

test('BGP: shutting the R1–R2 link drops the session (ADJCHANGE Down) and withdraws the routes', () => {
  bgpLab(); NET.W.consoleOut = [];
  ios('R2', ['enable', 'conf t', 'int g0/0', 'shutdown', 'end']);
  converge();
  assert.ok(NET.W.consoleOut.some(m => m.r === 'R1' && /%BGP-5-ADJCHANGE: neighbor .* Down/.test(m.text)));
  assert.doesNotMatch(NET.cli('R1', 'show ip route'), /^B/m);
  ios('R2', ['enable', 'conf t', 'int g0/0', 'no shutdown', 'end']); converge();
  assert.ok(ping('PC0', 'PC2') > 0);
});

test('round 5: a reply that ends at another host is lost for the sender (BUG-40)', () => {
  const e = bgpLab({ skip: { net: ['R1', 'G0/0'] } });     // R1 does not announce PC-0's LAN
  const t = NET.hostPing('PC0', e.PC2.ip).text;
  assert.equal((t.match(/Tiempo de espera agotado/g) || []).length, 4);
  assert.doesNotMatch(t, /inaccesible/);
  assert.doesNotMatch(NET.hostTrace('PC0', e.PC2.ip), /informes/);
});

test('round 5: BGP messages for no neighbor and wrong AS on both ends; ? in router mode (BUG-41/42/43)', () => {
  const e = bgpLab(); NET.W.consoleOut = [];
  ios('R1', ['enable', 'conf t', 'router bgp 100', `no neighbor ${e.R2['G0/0'][0]}`, 'end']); converge();
  assert.ok(NET.W.consoleOut.some(m => m.r === 'R1' && /Down Neighbor deleted/.test(m.text)));
  assert.ok(NET.W.consoleOut.some(m => m.r === 'R2' && /ADJCHANGE: neighbor .* Down/.test(m.text)));
  NET.W.consoleOut = [];
  ios('R1', ['enable', 'conf t', 'router bgp 100', `neighbor ${e.R2['G0/0'][0]} remote-as 300`, 'end']); converge();
  assert.ok(NET.W.consoleOut.some(m => m.r === 'R1' && /NOTIFICATION: sent to neighbor/.test(m.text)));
  assert.ok(NET.W.consoleOut.some(m => m.r === 'R2' && /NOTIFICATION: received from neighbor/.test(m.text)));
  NET.cli('R1', 'conf t'); NET.cli('R1', 'router bgp 100');
  const h = NET.cli('R1', '?');
  assert.match(h, /neighbor/); assert.doesNotMatch(h, /hostname/);
});

// ---------------------------------------------------------------- Topología 2: IPv6, RIPng / OSPFv3 (Guía 4)
const E2 = () => NET.expected(X, Y, 't2');
function v6Lab(proto, { skip = {} } = {}) {
  NET.init(X, Y, 't2'); const e = E2();
  for (const [a, ap, b, bp] of e.cabling) assert.ok(NET.addCable('utp', { dev: a, port: ap }, { dev: b, port: bp }).ok);
  const rid = { R1: '1.1.1.1', R2: '2.2.2.2', R3: '3.3.3.3' };
  for (const r of NET.ROUTERS) {
    const cmds = ['no', 'enable', 'conf t', 'no router rip', `hostname ${r}`];
    if (skip.routing !== r) cmds.push('ipv6 unicast-routing');
    if (proto === 'ospf3' && skip.rid !== r) cmds.push('ipv6 router ospf 1', `router-id ${rid[r]}`, 'exit');
    for (const ifn of ['G0/0', 'G0/1', 'G0/2']) {
      if (!e[r][ifn]) { cmds.push(`interface ${ifn}`, 'no ip address', 'shutdown', 'exit'); continue; }
      cmds.push(`interface ${ifn}`, 'no ip address', `ipv6 address ${e[r][ifn][0]}/64`, 'no shutdown');
      if (!(skip.iface && skip.iface[0] === r && skip.iface[1] === ifn)) cmds.push(proto === 'ripng' ? 'ipv6 rip infracom enable' : `ipv6 ospf 1 area ${skip.area === r ? 1 : 0}`);
      cmds.push('exit');
    }
    cmds.push('end');
    if (r === 'R1') { NET.cli(r, ''); NET.cli(r, 'enable'); NET.cli(r, 'conf t'); for (const c of cmds.slice(2)) NET.cli(r, c); } else ios(r, cmds);
  }
  for (const h of e.pcs) NET.setHost6(h, e[h].ip, '64', e[h].gw);
  converge();
  return e;
}
const ping6 = (a, b) => NET.hostPing6(a, E2()[b].ip).ok;

test('Topology 2 addressing follows the hoja de ruta example (Sección 5, Grupo 1)', () => {
  const e = NET.expected(5, 1, 't2');
  assert.equal(e.R1['G0/0'][0], '2001:ABCD:1435:A1::1');
  assert.equal(e.R2['G0/0'][0], '2001:ABCD:1435:A1::2');
  assert.equal(e.R3['G0/0'][0], '2002:ABCD:1435:B1::2');
  assert.equal(e.PC1.ip, '2002:ABCD:1435:C1::15');
  assert.equal(NET.fmt6(NET.parse6('2001:0db8:0000:0000:0000:0000:0000:0001')), '2001:DB8::1');
});

test('RIPng lab: [120/2] and [120/3] via FE80:: next hops, PC-1 reaches PC-2', () => {
  const e = v6Lab('ripng');
  const rt = NET.cli('R2', 'show ipv6 route');
  assert.match(rt, /^R   2002:ABCD:1435:D1::\/64 \[120\/3\]\n     via FE80::[0-9A-F:]+, GigabitEthernet0\/0$/m);
  assert.match(rt, /^R   2002:ABCD:1435:B1::\/64 \[120\/2\]/m);
  assert.match(rt, /^L   FF00::\/8 \[0\/0\]/m);
  assert.match(NET.cli('R1', 'show ipv6 protocols'), /IPv6 Routing Protocol is "rip infracom"\n  Interfaces:\n    GigabitEthernet0\/0/);
  assert.match(NET.cli('R1', 'show ipv6 interface brief'), /GigabitEthernet0\/0\s+\[up\/up\]\n    FE80::/);
  assert.ok(ping6('PC1', 'PC2') === 4);
  assert.match(NET.hostPing6('PC1', e.PC2.ip).text, /Respuesta desde 2002:abcd:1435:d1::32: tiempo=1ms/);
  assert.match(NET.cli('R2', `ping ${e.PC2.ip}`), /!!!!!/);
});

test('OSPFv3 lab: router-id by hand, FULL neighbours, [110/n] routes, PC-1 reaches PC-2', () => {
  const e = v6Lab('ospf3');
  assert.match(NET.cli('R1', 'show ipv6 ospf neighbor'), /2\.2\.2\.2\s+1\s+FULL\/(DR|BDR)/);
  assert.match(NET.cli('R1', 'show ipv6 ospf'), /Routing Process "ospfv3 1" with ID 1\.1\.1\.1/);
  assert.match(NET.cli('R2', 'show ipv6 route'), /^O   2002:ABCD:1435:D1::\/64 \[110\/3\]/m);
  assert.ok(ping6('PC1', 'PC2') === 4);
});

test('IPv6 frequent errors: no unicast-routing, RIPng not enabled on the LAN, no OSPFv3 router-id, area mismatch', () => {
  // R1 without ipv6 unicast-routing: "ipv6 rip … enable" is refused and R1 does not forward
  let e = v6Lab('ripng', { skip: { routing: 'R1' } });
  assert.match(ios('R1', ['enable', 'conf t', 'int g0/0', 'ipv6 rip infracom enable']), /% IPv6 routing not enabled/);
  assert.equal(ping6('PC1', 'PC2'), 0);
  // R3's LAN not in RIPng: its prefix is never advertised
  e = v6Lab('ripng', { skip: { iface: ['R3', 'G0/1'] } });
  assert.doesNotMatch(NET.cli('R2', 'show ipv6 route'), /D1::\/64/);
  assert.equal(ping6('PC1', 'PC2'), 0);
  // no router-id on R1: NORTRID and no neighbours
  e = v6Lab('ospf3', { skip: { rid: 'R1' } });
  assert.match(NET.cli('R1', 'show ipv6 ospf neighbor'), /no tiene router ID/);
  assert.equal(ping6('PC1', 'PC2'), 0);
  // R3 in area 1 on both links: no adjacency with R1
  e = v6Lab('ospf3', { skip: { area: 'R3' } });
  assert.doesNotMatch(NET.cli('R1', 'show ipv6 ospf neighbor'), /3\.3\.3\.3/);
});

test('round 7: Router Advertisements give a gateway; ::1 and own address are local; DUP_RTRID (BUG-47/48/50/54)', () => {
  let e = v6Lab('ripng');
  NET.setHost6('PC1', e.PC1.ip, '64', '');                       // no gateway typed: learned from R2's RA
  assert.equal(NET.effV6('PC1').gw, NET.linkLocal('R2', 'G0/1'));
  assert.equal(ping6('PC1', 'PC2'), 4);
  assert.match(NET.hostPing6('PC1', '::1').text, /Respuesta desde ::1: tiempo<1m/);
  // same address with another prefix length replaces it
  ios('R2', ['enable', 'conf t', 'int g0/0', `ipv6 address ${e.R2['G0/0'][0]}/48`, 'end']);
  assert.equal(NET.W.routers.R2.running.ifaces['G0/0'].v6.length, 1);
  assert.match(ios('R2', ['enable', 'conf t', 'int g0/0', `ipv6 address ${e.R2['G0/0'][0]} 255.255.255.0`]), /Invalid input/);
  // R2 and R3 are not neighbours (R1 sits between them): give them the same router ID
  e = v6Lab('ospf3'); NET.W.consoleOut = [];
  ios('R3', ['enable', 'conf t', 'ipv6 router ospf 1', 'router-id 2.2.2.2', 'end']); ios('R3', ['enable', 'clear ipv6 ospf process', 'yes']); converge();
  assert.ok(NET.W.consoleOut.some(m => /DUP_RTRID_AREA/.test(m.text)));
  assert.equal(ping6('PC1', 'PC2'), 0);
});

test('round 8: link-local ping from a PC (with %zone) and from a router; ipv6 unicast-routing in interface mode (BUG-49/55/56)', () => {
  const e = v6Lab('ripng');
  const ll = NET.fmt6(NET.linkLocal('R2', 'G0/1'), false);
  assert.equal(NET.hostPing6('PC1', ll + '%11').ok, 4);
  assert.match(ios('R1', ['enable', `ping ${NET.fmt6(NET.linkLocal('R2', 'G0/0'))}`]), /Output Interface: $/);
  assert.match(NET.cli('R1', 'g0/0'), /!!!!!/);
  ios('R3', ['enable', 'conf t', 'no ipv6 unicast-routing', 'end']);
  assert.match(ios('R3', ['enable', 'conf t', 'int g0/0', 'ipv6 unicast-routing']), /R3\(config\)#$/);
  assert.ok(NET.W.routers.R3.running.v6routing);
  NET.setHost6('PC1', '', '64', '');                               // back to automatic (SLAAC + RA)
  assert.ok(NET.effV6('PC1').auto);
  void e;
});

// ---------------------------------------------------------------- the lab switch (one 2960, ports split into VLAN groups)
// move the switch end of the cable that reaches a jack (or a router port) to another switch port
const moveSwEnd = (dev, port, to) => { const c = NET.W.cables.find(c => [c.a, c.b].some(x => x.dev === dev && x.port === port)); NET.removeCable(c.id); assert.ok(NET.addCable('straight', { dev, port }, { dev: NET.SW, port: to }).ok); };
test('switch: each LAN goes router → switch → PC jack; the plan passes the cabling check', () => {
  for (const topo of ['t1', 't2', 't3']) {
    NET.init(X, Y, topo); const e = NET.expected(X, Y, topo);
    assert.equal(NET.cablingDone(e), false);
    for (const [a, ap, b, bp] of e.cabling) assert.ok(NET.addCable(a === NET.SW || b === NET.SW ? 'straight' : 'cross', { dev: a, port: ap }, { dev: b, port: bp }).ok);
    assert.ok(NET.cablingDone(e), topo);
    assert.equal(e.lans.length, topo === 't3' ? 3 : 2);
  }
  // the frame from R2 to PC-1 crosses two cables: R2 → switch, switch → jack
  NET.init(X, Y); for (const [a, ap, b, bp] of E().cabling) NET.addCable('straight', { dev: a, port: ap }, { dev: b, port: bp });
  assert.equal(NET.l2Path('R2', 'G0/1', 'PC1', 'NIC').length, 2);
  ios('R2', ['no', 'enable', 'conf t', 'int g0/1', 'no shutdown', 'end']);
  // spanning tree: 15 s listening + 15 s learning (LED amber) before the port forwards (LED green)
  assert.equal(NET.linkLed(NET.SW, 'Fa0/1'), 'amber'); assert.equal(NET.stpState('Fa0/1'), 'listening');
  assert.deepEqual(NET.ethPeers('R2', 'G0/1'), [], 'no frames forwarded while listening');
  converge(); assert.equal(NET.linkLed(NET.SW, 'Fa0/1'), 'green');
  assert.deepEqual(NET.ethPeers('R2', 'G0/1').map(p => p.dev), ['PC1']);
  ios('R2', ['enable', 'conf t', 'int g0/1', 'shutdown', 'end']);
  assert.equal(NET.linkLed(NET.SW, 'Fa0/1'), 'off', 'R2 G0/1 shut: no link on the switch port');
  // a cable between two ports of the switch is a loop: STP blocks the higher port
  assert.ok(NET.addCable('straight', { dev: NET.SW, port: 'Fa0/5' }, { dev: NET.SW, port: 'Fa0/6' }).ok);
  converge(); assert.equal(NET.stpState('Fa0/6'), 'blocking'); assert.equal(NET.stpState('Fa0/5'), 'forwarding');
});
test('switch: VLAN groups keep LANs apart; router shut leaves the PC «conectada» but without gateway', () => {
  lab('rip'); converge();
  assert.ok(ping12());
  // PC-1 moved to a port of another group: every LED on, no ARP reply from the gateway
  moveSwEnd('PATCH', 'B05', 'Fa0/13'); converge();
  assert.ok(NET.hostLinkUp('PC1'));
  assert.equal(NET.hostPing('PC1', E().PC1.gw).ok, 0);
  assert.match(NET.cablingCheck(E()).find(x => x.h === 'PC1').why, /VLAN 10.*VLAN 20/);
  moveSwEnd('PATCH', 'B05', 'Fa0/7'); converge();       // any port of the right group works
  assert.ok(NET.cablingDone(E())); assert.ok(NET.hostPing('PC1', E().PC1.gw).ok >= 3);
  // the router's LAN port shut: the PC still has link (it is plugged into the switch)
  ios('R2', ['enable', 'conf t', 'int g0/1', 'shutdown', 'end']);
  assert.ok(NET.hostLinkUp('PC1'));
  assert.equal(NET.hostPing('PC1', E().PC1.gw).ok, 0);
});
test('switch: a LAN cabled straight to the jack works but is flagged; two LANs in one group are flagged', () => {
  lab('rip');
  const c = NET.W.cables.find(c => [c.a, c.b].some(x => x.dev === 'R2' && x.port === 'G0/1')); NET.removeCable(c.id);
  const j = NET.W.cables.find(c => [c.a, c.b].some(x => x.dev === 'PATCH' && x.port === 'B05')); NET.removeCable(j.id);
  assert.ok(NET.addCable('straight', { dev: 'R2', port: 'G0/1' }, { dev: 'PATCH', port: 'B05' }).ok);
  converge(); assert.ok(NET.hostPing('PC1', E().PC1.gw).ok >= 3);
  assert.match(NET.cablingCheck(E()).find(x => x.h === 'PC1').why, /pasa por el switch/);
  lab('rip');
  moveSwEnd('PATCH', 'B05', 'Fa0/11');
  moveSwEnd('R2', 'G0/1', 'Fa0/12');
  assert.match(NET.cablingCheck(E()).find(x => x.h === 'PC1').why, /mismo grupo/);
  // IPv4 still works on a shared segment: IOS ignores ARP and RIP from another subnet
  converge(); assert.ok(ping12());
});
test('broken cage: the PC in the wrong switch group is a fault, and moving the cable fixes it', () => {
  let f;
  for (let seed = 1; seed < 400; seed++) { NET.init(X, Y); f = NET.buildBroken('rip', 1, seed).faults[0]; if (f.kind === 'vlan') break; }
  assert.equal(f.kind, 'vlan');
  assert.equal(NET.challengeStatus()[0].fixed, false); assert.ok(!ping12());
  moveSwEnd('PATCH', f.jack, f.right); converge();
  assert.equal(NET.challengeStatus()[0].fixed, true); assert.ok(ping12());
});

test('round 12: show ip arp / arp -a; a router port on the 2960 negotiates 100 Mb/s', () => {
  lab('rip'); converge(); ping12();
  const a = ios('R2', ['enable', 'show ip arp']);
  assert.match(a, /Protocol {2}Address {10}Age \(min\) {2}Hardware Addr {3}Type {3}Interface/);
  assert.match(a, new RegExp(E().PC1.ip.replace(/\./g, '\\.') + ' +0 +00e0\\.f71a\\.2b01 +ARPA +GigabitEthernet0/1'));
  assert.match(ios('R2', ['show arp']), /GigabitEthernet0\/0/);
  const w = NET.hostArp('PC1');
  assert.match(w, /Interfaz: 192\.168\.30\.32/); assert.match(w, /192\.168\.30\.1 +00-01-64-03-a8-12 +dinámico/); assert.match(w, /192\.168\.30\.255 +ff-ff-ff-ff-ff-ff +estático/);
  assert.match(ios('R2', ['show interfaces g0/1']), /BW 100000 Kbit.*[\s\S]*Full Duplex, 100Mbps, media type is RJ45/);
  assert.match(ios('R2', ['show interfaces g0/0']), /Full Duplex, 1Gbps, media type is RJ45/);
});

test('round 13: a cable between two VLAN groups is no loop (both forward, VLANs merge); ARP caches follow the link', () => {
  lab('rip'); converge();
  assert.ok(NET.addCable('straight', { dev: NET.SW, port: 'Fa0/7' }, { dev: NET.SW, port: 'Fa0/15' }).ok);
  converge();
  assert.equal(NET.stpState('Fa0/7'), 'forwarding'); assert.equal(NET.stpState('Fa0/15'), 'forwarding');
  assert.ok(NET.ethPeers('PC1', 'NIC').some(p => p.dev === 'PC2'), 'VLAN 10 and VLAN 20 are now one broadcast domain');
  // PC-1 learns its gateway, then its jack cable is pulled: Windows empties the ARP cache
  lab('rip'); converge(); ping12();
  assert.match(NET.hostArp('PC1'), /192\.168\.30\.1 .*dinámico/);
  const j = NET.W.cables.find(c => [c.a, c.b].some(x => x.dev === 'PATCH' && x.port === 'B05'));
  const other = j.a.dev === 'PATCH' ? j.b : j.a;
  NET.removeCable(j.id);
  assert.equal(NET.hostArp('PC1'), 'No se encontraron entradas ARP.');
  // back in, but in another VLAN group: no cache → ARP unanswered → «Host de destino inaccesible»
  assert.ok(NET.addCable('straight', { dev: 'PATCH', port: 'B05' }, { dev: NET.SW, port: 'Fa0/13' }).ok); converge();
  assert.match(NET.hostPing('PC1', E().PC1.gw).text, /Host de destino inaccesible/);
  assert.doesNotMatch(NET.hostArp('PC1'), /192\.168\.30\.1 /);
  // in the right group it works again; then R2 G0/1 goes down: R2 forgets that interface's entries
  NET.removeCable(NET.cableAt('PATCH', 'B05').id); NET.addCable('straight', { dev: 'PATCH', port: 'B05' }, { dev: NET.SW, port: other.port }); converge();
  assert.ok(NET.hostPing('PC1', E().PC1.gw).ok >= 3);
  ios('R2', ['enable', 'conf t', 'int g0/1', 'shutdown', 'end']);
  assert.doesNotMatch(ios('R2', ['show ip arp']), new RegExp(E().PC1.ip.replace(/\./g, '\\.')));
  // the PC still has its gateway cached for a while: frames go out and are lost → «Tiempo de espera agotado»
  const t = NET.hostPing('PC1', E().PC1.gw).text;
  assert.match(t, /Tiempo de espera agotado/); assert.doesNotMatch(t, /inaccesible/);
  for (let i = 0; i < 3; i++) NET.tick();       // > 30 s later the entry has expired
  assert.match(NET.hostPing('PC1', E().PC1.gw).text, /Host de destino inaccesible/);
});

test('round 14: a stray switch-to-switch cable is flagged by the cabling check (BUG-79)', () => {
  lab('rip'); assert.ok(NET.cablingDone(E()));
  NET.addCable('straight', { dev: NET.SW, port: 'Fa0/7' }, { dev: NET.SW, port: 'Fa0/15' });
  assert.equal(NET.cablingDone(E()), false);
  assert.match(NET.cablingCheck(E()).find(x => x.kind === 'sw').why, /une la VLAN 10 con la VLAN 20/);
  NET.removeCable(NET.cableAt(NET.SW, 'Fa0/7').id);
  NET.addCable('straight', { dev: NET.SW, port: 'Fa0/5' }, { dev: NET.SW, port: 'Fa0/6' });
  assert.match(NET.cablingCheck(E()).find(x => x.kind === 'sw').why, /bucle dentro de la VLAN 10/);
});

test('cabling export lists the cables currently connected', () => {
  NET.init(X, Y);
  assert.match(NET.cablingExport(), /Ningún cable está conectado/);
  for (const [a, ap, b, bp] of E().cabling) assert.ok(NET.addCable('utp', { dev: a, port: ap }, { dev: b, port: bp }).ok);
  const t = NET.cablingExport();
  assert.match(t, new RegExp(`Cables conectados: \\*\\*${E().cabling.length}\\*\\*`));
  assert.match(t, /## C1 · Cable directo/);
  assert.ok(t.includes(`**${NET.label({ dev: E().cabling[0][0], port: E().cabling[0][1] })}**`), 'the export mentions both ends of the cable');
});
