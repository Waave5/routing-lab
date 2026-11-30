export const ROUTERS = ['R1', 'R2', 'R3'];
export const PHYS = ['G0/0', 'G0/1', 'G0/2'];
export const ROWS = 'ABCDEFGH', COLS = 12;
export const PATCH_PORTS = [...ROWS].flatMap(r => Array.from({ length: COLS }, (_, i) => r + String(i + 1).padStart(2, '0')));
export const longIf = n => n.startsWith('G') ? 'GigabitEthernet' + n.slice(1) : n;
export const isLoop = n => n.startsWith('Loopback');
// The switch the lab lends to each group: one Catalyst 2960 (SW5 in the cage) for every topology.
// Its 24 FastEthernet ports come split into three VLANs of 8 ports, so the LANs of a topology stay
// apart (each LAN in its own group), just like the separate switches of the guide's diagrams.
export const SW = 'SW5';
export const SW_PORTS = Array.from({ length: 24 }, (_, i) => 'Fa0/' + (i + 1));
export const vlanOf = p => [10, 20, 30][Math.floor((+p.split('/')[1] - 1) / 8)];
export const vlanRange = v => { const k = [10, 20, 30].indexOf(v); return `Fa0/${k * 8 + 1}–${k * 8 + 8}`; };
// Physical plan for one topology: router-to-router links go direct; LAN i goes router → switch (VLAN group i) → PC jack.
const plan = (links, lans) => ({ links, lans, cabling: [...links, ...lans.flatMap(([r, ifn, , jack], i) => [[r, ifn, SW, 'Fa0/' + (i * 8 + 1)], [SW, 'Fa0/' + (i * 8 + 2), 'PATCH', jack]])] });
export const REF_BW = 100; // Mbps — IOS default auto-cost reference-bandwidth
export const ospfCost = ifn => isLoop(ifn) ? 1 : Math.max(1, Math.floor(REF_BW / 1000)); // GigabitEthernet = 1

export function blankCfg() { return { hostname: 'Router', ifaces: Object.fromEntries(PHYS.map(p => [p, { ip: null, len: null, shut: true }])), rip: null, ospf: null, bgp: null, domainLookup: true }; }
// The lab PCs (stations). PC-0 is only wired into Topología 3.
export const PCS = ['PC0', 'PC1', 'PC2'];
export const pcName = h => /^PC\d$/.test(h) ? 'PC-' + h.slice(2) : h;
export const pcsOf = topo => topo === 't3' ? ['PC0', 'PC1', 'PC2'] : ['PC1', 'PC2'];
export const topoOf = act => act === 'bgp' ? 't3' : act === 'ripng' || act === 'ospf3' ? 't2' : 't1';

// Expected addressing for Topología 1 (hoja de ruta, sección 5.1). X = sección, Y = grupo.
export function expected(X, Y, topo = 't1') {
  const YX = +(String(Y) + String(X));
  if (topo === 't3') return expected3(X, Y, YX);
  if (topo === 't2') return expected2(X, Y, YX);
  return {
    topo: 't1', pcs: pcsOf('t1'),
    R1: { 'G0/0': ['192.168.10.' + Y, 24], 'G0/1': ['192.168.20.' + Y, 24] },
    R2: { 'G0/0': ['192.168.10.' + (Y + 1), 24], 'G0/1': ['192.168.30.1', 24], 'Loopback2': [`172.16.${X}.${Y}`, 16] },
    R3: { 'G0/0': ['192.168.20.' + (Y + 1), 24], 'G0/1': ['192.168.40.1', 24], 'Loopback3': [`172.17.${X}.${Y}`, 16] },
    PC1: { ip: '192.168.30.' + YX, len: 24, gw: '192.168.30.1' },
    PC2: { ip: '192.168.40.' + YX, len: 24, gw: '192.168.40.1' },
    YX, valid: YX <= 254 && Y + 1 <= 254,
    // physical plan: links [routerA, portA, routerB, portB]; LANs [router, port, PC, jack]; cabling = the concrete cables
    ...plan([['R1', 'G0/0', 'R2', 'G0/0'], ['R1', 'G0/1', 'R3', 'G0/0']], [['R2', 'G0/1', 'PC1', 'B05'], ['R3', 'G0/1', 'PC2', 'F05']]),
  };
}

// Topología 3 (hoja de ruta, sección 5.3; Guía 5): three autonomous systems, R2 in the middle.
// «YX» is concatenation; «X+1» and «X+Y» are sums.
export function expected3(X, Y, YX) {
  return {
    topo: 't3', pcs: pcsOf('t3'),
    R1: { 'G0/0': ['192.168.10.1', 24], 'G0/1': ['192.168.30.' + (X + 1), 24] },
    R2: { 'G0/0': ['192.168.30.' + YX, 24], 'G0/1': ['192.168.40.' + YX, 24], 'G0/2': ['192.168.60.1', 24] },
    R3: { 'G0/0': ['192.168.40.' + (X + 1), 24], 'G0/1': ['192.168.50.1', 24] },
    PC0: { ip: '192.168.10.' + (X + Y), len: 24, gw: '192.168.10.1' },
    PC1: { ip: '192.168.60.' + (X + Y), len: 24, gw: '192.168.60.1' },
    PC2: { ip: '192.168.50.' + (X + Y), len: 24, gw: '192.168.50.1' },
    asn: { R1: 100, R2: 200, R3: 300 },
    YX, valid: YX <= 254 && X + Y <= 254 && YX !== X + 1,
    ...plan([['R1', 'G0/1', 'R2', 'G0/0'], ['R2', 'G0/1', 'R3', 'G0/0']], [['R1', 'G0/0', 'PC0', 'D05'], ['R2', 'G0/2', 'PC1', 'B05'], ['R3', 'G0/1', 'PC2', 'F05']]),
  };
}

// Topología 2 (hoja de ruta, sección 5.2; Guía 4): the same chain as Topología 1, IPv6 only, no loopbacks.
// Y, Y+1 and YX are written as they are, as hexadecimal digits (Sección 5, Grupo 1: PC-1 = …:C1::15).
export function expected2(X, Y, YX) {
  const P = '2001:ABCD:1435:', Q = '2002:ABCD:1435:';
  return {
    topo: 't2', pcs: pcsOf('t2'), v6: true,
    R1: { 'G0/0': [P + 'A1::' + Y, 64], 'G0/1': [Q + 'B1::' + Y, 64] },
    R2: { 'G0/0': [P + 'A1::' + (Y + 1), 64], 'G0/1': [Q + 'C1::1', 64] },
    R3: { 'G0/0': [Q + 'B1::' + (Y + 1), 64], 'G0/1': [Q + 'D1::1', 64] },
    PC1: { ip: Q + 'C1::' + YX, len: 64, gw: Q + 'C1::1' },
    PC2: { ip: Q + 'D1::' + YX, len: 64, gw: Q + 'D1::1' },
    YX, valid: String(YX).length <= 4,
    ...plan([['R1', 'G0/0', 'R2', 'G0/0'], ['R1', 'G0/1', 'R3', 'G0/0']], [['R2', 'G0/1', 'PC1', 'B05'], ['R3', 'G0/1', 'PC2', 'F05']]),
  };
}
