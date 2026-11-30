export const ROUTERS = ['R1', 'R2', 'R3'];
export const PHYS = ['G0/0', 'G0/1', 'G0/2'];
export const ROWS = 'ABCDEFGH', COLS = 12;
export const PATCH_PORTS = [...ROWS].flatMap(r => Array.from({ length: COLS }, (_, i) => r + String(i + 1).padStart(2, '0')));
export const longIf = n => n.startsWith('G') ? 'GigabitEthernet' + n.slice(1) : n;
export const isLoop = n => n.startsWith('Loopback');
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
    // physical plan: [routerA, portA, routerB|PATCH, portB]
    cabling: [['R1', 'G0/0', 'R2', 'G0/0'], ['R1', 'G0/1', 'R3', 'G0/0'], ['R2', 'G0/1', 'PATCH', 'B05'], ['R3', 'G0/1', 'PATCH', 'F05']],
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
    cabling: [['R1', 'G0/1', 'R2', 'G0/0'], ['R2', 'G0/1', 'R3', 'G0/0'], ['R1', 'G0/0', 'PATCH', 'D05'], ['R2', 'G0/2', 'PATCH', 'B05'], ['R3', 'G0/1', 'PATCH', 'F05']],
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
    cabling: [['R1', 'G0/0', 'R2', 'G0/0'], ['R1', 'G0/1', 'R3', 'G0/0'], ['R2', 'G0/1', 'PATCH', 'B05'], ['R3', 'G0/1', 'PATCH', 'F05']],
  };
}
