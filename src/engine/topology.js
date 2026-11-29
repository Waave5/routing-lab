export const ROUTERS = ['R1', 'R2', 'R3'];
export const PHYS = ['G0/0', 'G0/1', 'G0/2'];
export const ROWS = 'ABCDEFGH', COLS = 12;
export const PATCH_PORTS = [...ROWS].flatMap(r => Array.from({ length: COLS }, (_, i) => r + String(i + 1).padStart(2, '0')));
export const longIf = n => n.startsWith('G') ? 'GigabitEthernet' + n.slice(1) : n;
export const isLoop = n => n.startsWith('Loopback');
export const REF_BW = 100; // Mbps — IOS default auto-cost reference-bandwidth
export const ospfCost = ifn => isLoop(ifn) ? 1 : Math.max(1, Math.floor(REF_BW / 1000)); // GigabitEthernet = 1

export function blankCfg() { return { hostname: 'Router', ifaces: Object.fromEntries(PHYS.map(p => [p, { ip: null, len: null, shut: true }])), rip: null, ospf: null, domainLookup: true }; }

// Expected addressing for Topología 1 (hoja de ruta, sección 5.1). X = sección, Y = grupo.
export function expected(X, Y) {
  const YX = +(String(Y) + String(X));
  return {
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
