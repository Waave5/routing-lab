import * as NET from '../engine/index.js';
import { UI } from './state.js';
import { U } from './util.js';

// ------------------------------------------------------------------ tasks
export function E() { return NET.expected(UI.X, UI.Y); }
export const TASKS = [
  { id: 'plan', t: 'Calcula tu tabla de direccionamiento (Guía 1).', hints: ['«YX» es el número de grupo seguido del número de sección. No es una multiplicación.', '«Y+1» sí es una suma.'] },
  { id: 'cabling', t: 'Cablea la Topología 1 en la jaula: R1–R2, R1–R3 y cada LAN hasta la toma de su PC en el patch panel.', hints: ['Cada enlace es un patch cord UTP. El nombre de la interfaz importa: usa las de la tabla.', 'Los PC no están en la jaula: su cable llega a una toma del patch panel. Busca la toma de tu puesto en la hoja.', 'El LED del puerto solo se enciende si hay enlace y la interfaz no está apagada.'] },
  { id: 'console', t: 'Entra por consola a R1, R2 y R3 con PuTTY.', hints: ['El cable de consola va del puerto CONSOLE (celeste) del router al puerto serial DB-9 del PC.', 'PuTTY necesita el COM correcto: búscalo en el Administrador de dispositivos del PC.', 'Para configurar otro router, mueve el cable de consola.'] },
  { id: 'ifaces', t: 'En cada router: hostname, direcciones de la tabla e interfaces encendidas (Guía 2).', hints: ['show ip interface brief te dice si cada interfaz está up/up.', 'Una interfaz nueva viene apagada administrativamente.', '¿Revisaste show running-config de R1? Puede no ser tu configuración.'] },
  { id: 'pcs', t: 'Configura IP, máscara y puerta de enlace de PC-1 y PC-2.', hints: ['La puerta de enlace es la IP de la interfaz del router que está en la LAN del PC.'] },
  { id: 'local', t: 'Pruebas locales: cada PC hace ping a su gateway, y PC-1 → PC-2 todavía falla.', hints: ['Si el ping al gateway falla, revisa el LED, la toma del patch panel y la IP del PC.', 'Antes del enrutamiento PC-1 no debe alcanzar a PC-2. Mira show ip route en R2: ¿qué redes conoce?'] },
  { id: 'routing', t: '', hints: [] },
  { id: 'e2e', t: 'Ping de PC-1 a PC-2 con éxito.', hints: ['Si se pierden los primeros pings, mira el registro: puede ser ARP.', 'Revisa show ip route en los tres routers: ¿todos conocen las cuatro LAN?'] },
];
export function routingTask() {
  return UI.act === 'rip'
    ? { t: 'Configura RIPv1 en los tres routers anunciando todas sus redes (Guía 3).', hints: ['show ip protocols muestra qué redes anuncia cada router y qué versión envía y recibe.', 'Cada router debe anunciar todas sus redes conectadas, incluida la loopback.', 'Compara la versión de RIP configurada en los tres routers.'] }
    : { t: 'Configura OSPF (área 0) en los tres routers con máscaras wildcard (Guía 3).', hints: ['La wildcard es 255.255.255.255 menos la máscara de subred.', 'El área tiene que ser la misma en los dos extremos de cada enlace.', 'show ip ospf neighbor debe mostrar FULL hacia cada vecino.'] };
}
export function routerOk(r) {
  const W = NET.W, e = E()[r], c = W.routers[r].running;
  if (c.hostname !== r) return false;
  for (const [ifn, [ip, len]] of Object.entries(e)) { const i = c.ifaces[ifn]; if (!i || i.ip !== ip || i.len !== len || !NET.ifUp(r, ifn)) return false; }
  return true;
}
export function cablingOk() {
  return E().cabling.every(([a, ap, b, bp]) => { const c = NET.cableAt(a, ap); if (!c || c.type !== 'utp') return false; const o = NET.otherEnd(c, a, ap); return o.dev === b && o.port === bp; });
}
export function routingOk() {
  const W = NET.W, e = E();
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
    case 'pcs': return ['PC1', 'PC2'].every(h => { const H = W.hosts[h], x = e[h]; return H.ip === x.ip && H.len === x.len && H.gw === x.gw; });
    case 'local': return !!(P.gw1 && P.gw2 && P.remoteFail);
    case 'routing': return routingOk();
    case 'e2e': return !!P.e2e;
  }
}
