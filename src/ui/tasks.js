import * as NET from '../engine/index.js';
import { UI } from './state.js';
import { U } from './util.js';

// ------------------------------------------------------------------ tasks
export const topo = () => NET.topoOf(UI.act);
export function E() { return NET.expected(UI.X, UI.Y, topo()); }
const TASKS1 = [
  { id: 'plan', t: 'Calcula tu tabla de direccionamiento (Guía 1).', hints: ['«YX» es el número de grupo seguido del número de sección. No es una multiplicación.', '«Y+1» sí es una suma.'] },
  { id: 'cabling', t: 'Cablea la Topología 1 en la jaula: R1–R2 y R1–R3 de router a router, y cada LAN por el switch: router → switch SW5 → toma del PC en el patch panel.', hints: ['El nombre de la interfaz importa: usa las de la tabla (R1 G0/0–R2 G0/0, R1 G0/1–R3 G0/0).', 'En esta simulación el switch SW5 viene con sus puertos en tres grupos (supuesto: confírmalo con el monitor): VLAN 10 (Fa0/1–8), VLAN 20 (Fa0/9–16) y VLAN 30 (Fa0/17–24). El router y el PC de una misma LAN van en el mismo grupo; cada LAN en un grupo distinto.', 'Los PC no están en la jaula: su cable llega a una toma del patch panel (PC-1 en B05, PC-2 en F05). De esa toma sale un cable al switch.', 'Regla clásica: equipos distintos (router–switch, PC–switch) con cable directo; equipos iguales (router–router) con cable cruzado. Los 2911 y 2960 tienen Auto-MDIX y se adaptan al otro tipo, por eso la simulación acepta ambos; usa el que dice la regla.'] },
  { id: 'console', t: 'Entra por consola a R1, R2 y R3 con PuTTY.', hints: ['El cable de consola va del puerto CONSOLE (celeste) del router al puerto serial DB-9 del PC.', 'PuTTY necesita el COM correcto: búscalo en el Administrador de dispositivos del PC.', 'Para configurar otro router, mueve el cable de consola.'] },
  { id: 'ifaces', t: 'En cada router: hostname, direcciones de la tabla e interfaces encendidas (Guía 2).', hints: ['show ip interface brief te dice si cada interfaz está up/up.', 'Una interfaz nueva viene apagada administrativamente.', '¿Revisaste show running-config de R1? Puede no ser tu configuración.'] },
  { id: 'pcs', t: 'Configura IP, máscara y puerta de enlace de PC-1 y PC-2.', hints: ['La puerta de enlace es la IP de la interfaz del router que está en la LAN del PC.'] },
  { id: 'local', t: 'Pruebas locales: cada PC hace ping a su puerta de enlace. Si todavía no configuraste el enrutamiento, PC-1 → PC-2 debe fallar.', hints: ['Si el ping al gateway falla, revisa el LED, la toma del patch panel, que el PC y su router estén en el mismo grupo del switch y la IP del PC.', 'Recién conectado, un puerto del switch pasa unos 30 s en ámbar (STP: escuchando y aprendiendo) y no reenvía nada. Espera a que se ponga verde (el reloj tiene que estar en marcha, o pulsa Paso) antes de concluir que algo está mal.', 'Antes del enrutamiento PC-1 no debe alcanzar a PC-2. Mira show ip route en R2: ¿qué redes conoce?'] },
  { id: 'routing', t: '', hints: [] },
  { id: 'e2e', t: 'Ping de PC-1 a PC-2 con éxito.', hints: ['Si se pierden los primeros pings, mira el registro: puede ser ARP.', 'Revisa show ip route en los tres routers: ¿todos conocen las cuatro LAN?'] },
];
const T3 = {
  plan: { t: 'Calcula tu tabla de direccionamiento de la Topología 3 (Guía 1).', hints: ['«YX» es el número de grupo seguido del número de sección: no es una multiplicación.', '«X+1» y «X+Y» sí son sumas. Ejemplo de la hoja de ruta (sección 5, grupo 1): R1 G0/1 = 192.168.30.6 y R2 G0/0 = 192.168.30.15.'] },
  cabling: { t: 'Cablea la Topología 3: R1 G0/1–R2 G0/0 y R2 G0/1–R3 G0/0 de router a router, y las tres LAN (R1 G0/0, R2 G0/2, R3 G0/1) por el switch SW5 hasta las tomas de PC-0, PC-1 y PC-2.', hints: ['En esta topología R2 está en el medio y usa sus tres puertos: G0/0, G0/1 y G0/2.', 'Tres LAN, tres grupos del switch (supuesto de la simulación): VLAN 10 (Fa0/1–8), VLAN 20 (Fa0/9–16) y VLAN 30 (Fa0/17–24). Cada router con su PC en el mismo grupo.', 'Las tomas de los tres puestos: PC-0 en D05, PC-1 en B05, PC-2 en F05. De cada toma sale un cable al switch.', 'Regla clásica: equipos distintos (router–switch, PC–switch) con cable directo; equipos iguales (router–router) con cable cruzado. Los 2911 y 2960 tienen Auto-MDIX y se adaptan al otro tipo, por eso la simulación acepta ambos; usa el que dice la regla.'] },
  pcs: { t: 'Configura IP, máscara y puerta de enlace de PC-0, PC-1 y PC-2.', hints: ['La puerta de enlace de cada PC es la IP del router en su LAN: 192.168.10.1, 192.168.60.1 y 192.168.50.1.'] },
  local: { t: 'Pruebas locales: cada PC hace ping a su puerta de enlace, y cada router a sus vecinos. Sin BGP, los PCs todavía no se alcanzan entre sí.', hints: ['Si el ping al gateway falla, revisa el LED, la toma del patch panel, que el PC y su router estén en el mismo grupo del switch y la IP del PC.', 'Recién conectado, un puerto del switch pasa unos 30 s en ámbar (STP: escuchando y aprendiendo) y no reenvía nada. Espera a que se ponga verde (el reloj tiene que estar en marcha, o pulsa Paso) antes de concluir que algo está mal.', 'Antes de configurar BGP, revisa que cada router haga ping a la IP del vecino: BGP necesita que se alcancen.'] },
  e2e: { t: 'Ping entre los tres PCs con éxito (PC-0 ↔ PC-1, PC-0 ↔ PC-2, PC-1 ↔ PC-2).', hints: ['Si las sesiones están Established pero el ping falla, a algún router le falta un network: el paquete llega pero la respuesta no tiene ruta de regreso.', 'show ip bgp en R1: la red 192.168.50.0 debe tener el Path «200 300».'] },
};
const T2 = {
  cabling: { t: 'Cablea la Topología 2 (la misma cadena que la Topología 1): R1–R2 y R1–R3 de router a router, y cada LAN por el switch SW5 hasta la toma de su PC.', hints: ['El nombre de la interfaz importa: usa las de la tabla (R1 G0/0–R2 G0/0, R1 G0/1–R3 G0/0).', 'En esta simulación el switch SW5 viene con sus puertos en tres grupos (supuesto: confírmalo con el monitor): VLAN 10 (Fa0/1–8), VLAN 20 (Fa0/9–16) y VLAN 30 (Fa0/17–24). El router y el PC de una misma LAN van en el mismo grupo; cada LAN en un grupo distinto.', 'Los PC no están en la jaula: su cable llega a una toma del patch panel (PC-1 en B05, PC-2 en F05). De esa toma sale un cable al switch.', 'Regla clásica: equipos distintos (router–switch, PC–switch) con cable directo; equipos iguales (router–router) con cable cruzado. Los 2911 y 2960 tienen Auto-MDIX y se adaptan al otro tipo, por eso la simulación acepta ambos; usa el que dice la regla.'] },
  plan: { t: 'Calcula tu tabla de direccionamiento IPv6 de la Topología 2 (Guía 4).', hints: ['Y, Y+1 y YX se escriben tal cual como dígitos del último grupo: sección 5, grupo 1 → PC-1 = 2002:ABCD:1435:C1::15.', 'Todas las redes son /64. «::» reemplaza una sola secuencia de grupos en cero.'] },
  ifaces: { t: 'En cada router: hostname, ipv6 unicast-routing, direcciones IPv6 de la tabla e interfaces encendidas (Guía 4).', hints: ['Sin «ipv6 unicast-routing» el router no reenvía IPv6 ni ejecuta RIPng u OSPFv3.', 'ipv6 address 2001:ABCD:1435:A1::1/64: la longitud del prefijo va pegada con «/», no hay máscara.', 'show ipv6 interface brief muestra la link-local (FE80::…) y la global de cada interfaz.'] },
  pcs: { t: 'Configura dirección IPv6, longitud de prefijo (64) y puerta de enlace de PC-1 y PC-2.', hints: ['La puerta de enlace es la IPv6 del router en la LAN del PC: 2002:ABCD:1435:C1::1 y 2002:ABCD:1435:D1::1.'] },
  local: { t: 'Pruebas locales: cada PC hace ping (IPv6) a su puerta de enlace. Si todavía no configuraste el enrutamiento, PC-1 → PC-2 debe fallar.', hints: ['Si el ping al gateway falla, revisa el LED, la toma del patch panel, que el PC y su router estén en el mismo grupo del switch y la dirección del PC.', 'Recién conectado, un puerto del switch pasa unos 30 s en ámbar (STP) y no reenvía nada: espera a que se ponga verde (con el reloj en marcha, o pulsa Paso).'] },
};
export function tasks() {
  if (topo() === 't2') return TASKS1.map(t => T2[t.id] ? { id: t.id, ...T2[t.id] } : t);
  if (topo() !== 't3') return TASKS1;
  return TASKS1.map(t => T3[t.id] ? { id: t.id, ...T3[t.id] } : t);
}
export const TASKS = TASKS1;

export function routingTask() {
  if (UI.act === 'ripng') return { t: 'Configura RIPng en los tres routers: «ipv6 rip &lt;nombre&gt; enable» en cada interfaz que participa, incluidas las LAN (Guía 4).', hints: ['RIPng no usa «network»: se habilita interfaz por interfaz. El nombre del proceso es local a cada router.', 'show ipv6 protocols lista las interfaces con RIPng. show ipv6 route debe mostrar «R … [120/2]» y «[120/3]» vía FE80::…'] };
  if (UI.act === 'ospf3') return { t: 'Configura OSPFv3: «ipv6 router ospf 1» con router-id manual (1.1.1.1, 2.2.2.2, 3.3.3.3) e «ipv6 ospf 1 area 0» en cada interfaz (Guía 4).', hints: ['Sin direcciones IPv4 el router no puede elegir un router ID: hay que escribirlo con router-id.', 'El área debe coincidir en los dos extremos de cada enlace.', 'show ipv6 ospf neighbor debe mostrar FULL hacia cada vecino.'] };
  if (UI.act === 'bgp') return { t: 'Configura BGP: R1 en el AS 100, R2 en el AS 200 y R3 en el AS 300. Un neighbor por cada vecino y un network … mask por cada red propia (Guía 5).', hints: ['La dirección del neighbor es la IP de la interfaz del vecino, en la red que comparten. remote-as es el AS del vecino, no el propio.', 'network necesita la máscara exacta de la tabla de enrutamiento: network 192.168.10.0 mask 255.255.255.0.', 'show ip bgp summary: si la última columna es un número, la sesión está establecida; si dice Idle o Active, no.'] };
  return UI.act === 'rip'
    ? { t: 'Configura RIPv1 en los tres routers anunciando todas sus redes (Guía 3).', hints: ['show ip protocols muestra qué redes anuncia cada router y qué versión envía y recibe.', 'Cada router debe anunciar todas sus redes conectadas, incluida la loopback.', 'Compara la versión de RIP configurada en los tres routers.'] }
    : { t: 'Configura OSPF (área 0) en los tres routers con máscaras wildcard (Guía 3).', hints: ['La wildcard es 255.255.255.255 menos la máscara de subred.', 'El área tiene que ser la misma en los dos extremos de cada enlace.', 'show ip ospf neighbor debe mostrar FULL hacia cada vecino.'] };
}
export const same6 = (a, b) => { const x = NET.parse6(a || ''), y = NET.parse6(b || ''); return x != null && x === y; };
export function routerOk(r) {
  const W = NET.W, e = E()[r], c = W.routers[r].running;
  if (c.hostname !== r) return false;
  if (topo() === 't2') {
    if (!c.v6routing) return false;
    for (const [ifn, [ip, len]] of Object.entries(e)) { const i = c.ifaces[ifn]; if (!i || !(i.v6 || []).some(x => x.len === len && same6(x.addr, ip)) || !NET.ifUp(r, ifn)) return false; }
    return true;
  }
  for (const [ifn, [ip, len]] of Object.entries(e)) { const i = c.ifaces[ifn]; if (!i || i.ip !== ip || i.len !== len || !NET.ifUp(r, ifn)) return false; }
  return true;
}
export const cablingOk = () => NET.cablingDone(E());
export function routingOk() {
  const W = NET.W, e = E();
  if (topo() === 't2') {
    // every router routes IPv6 and runs the protocol on every interface of the table
    return NET.ROUTERS.every(r => { const c = W.routers[r].running; if (!c.v6routing) return false;
      return Object.keys(e[r]).every(ifn => UI.act === 'ripng' ? NET.ripngOn(r, ifn) : NET.ospf3On(r, ifn) && c.ifaces[ifn].ospf3.area === '0'); });
  }
  if (UI.act === 'bgp') {
    // every router runs BGP in its AS and has a route to every network of the topology
    const nets = [...new Set(NET.ROUTERS.flatMap(r => Object.values(e[r]).map(([ip, len]) => U.netStr(ip, len) + '/' + len)))];
    return NET.ROUTERS.every(r => { const c = W.routers[r].running; if (!c.bgp || c.bgp.asn !== e.asn[r]) return false; const rt = NET.routingTable(r); return nets.every(k => rt.some(x => x.net + '/' + x.len === k)); });
  }
  return NET.ROUTERS.every(r => {
    const c = W.routers[r].running, ifs = Object.entries(e[r]);
    if (UI.act === 'rip') { if (!c.rip || (c.rip.version && c.rip.version !== 1)) return false; return ifs.every(([, [ip]]) => c.rip.nets.includes(U.majorOf(ip))); }
    if (!c.ospf) return false;
    return ifs.every(([ifn]) => { const ar = NET.ospfOn(r, ifn) && ospfAreaOf(r, ifn); return ar === '0'; });
  });
}
export function ospfAreaOf(r, ifn) { const c = NET.W.routers[r].running, i = c.ifaces[ifn]; if (!c.ospf || !i || !i.ip) return null; const nets = [...c.ospf.nets].sort((a, b) => U.ip2i(a.wild) - U.ip2i(b.wild)); for (const n of nets) { const w = U.ip2i(n.wild); if (((U.ip2i(i.ip) & ~w) >>> 0) === ((U.ip2i(n.net) & ~w) >>> 0)) return n.area; } return null; }
export function taskDone(id) {
  const W = NET.W, e = E(), P = W.progress;
  switch (id) {
    case 'plan': return UI.planOk;
    case 'cabling': return cablingOk();
    case 'console': return NET.ROUTERS.every(r => W.visited[r]);
    case 'ifaces': return NET.ROUTERS.every(routerOk);
    case 'pcs': if (topo() === 't2') return e.pcs.every(h => { const v = W.hosts[h].v6, x = e[h]; return !!v && same6(v.addr, x.ip) && v.len === x.len && same6(v.gw, x.gw); });
      return e.pcs.every(h => { const H = W.hosts[h], x = e[h]; return H.ip === x.ip && H.len === x.len && H.gw === x.gw; });
    case 'local': return e.pcs.every(h => P['gw' + h]) && !!(P.remoteFail || NET.ROUTERS.some(r => (topo() === 't2' ? NET.learned6(r) : NET.learnedCount(r)) > 0));
    case 'routing': return routingOk();
    case 'e2e': if (topo() !== 't3') return !!P.e2e; return [['PC0', 'PC1'], ['PC0', 'PC2'], ['PC1', 'PC2']].every(([a, b]) => P.pairs && (P.pairs[a + b] || P.pairs[b + a]));
  }
}
