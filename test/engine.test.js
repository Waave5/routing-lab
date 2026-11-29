// Engine tests: run with `npm test` (node:test, no browser needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as NET from '../src/engine/index.js';

const X = 2, Y = 3;
const E = () => NET.expected(X, Y);
const converge = () => { for (let i = 0; i < 40 && NET.busy(); i++) NET.tick(); };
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
  if (f.kind === 'port' || f.kind === 'jack') {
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
