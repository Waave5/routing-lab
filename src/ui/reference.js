import { $, U } from './util.js';

// ------------------------------------------------------------------ Referencia tab (resumen de la Referencia rápida del Lab 4, partes IPv4)
export function renderRef() {
  const tbl = (head, rows) => `<div class="tblwrap"><table><thead><tr>${head.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i === 0 ? 'mono' : ''}" style="white-space:normal">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  $('#pane-ref').innerHTML = `
  <div class="sect"><span class="eyebrow">Referencia rápida · Laboratorio 4</span><h2>Comandos y solución de problemas</h2>
    <p class="note">Resumen de la Referencia rápida del curso, de la Guía 4 (IPv6) y de la Guía 5 (BGP). Todo lo de esta pestaña funciona en la consola del simulador, salvo lo marcado «no simulado».</p></div>
  <div class="sect"><span class="eyebrow">Modos de la CLI</span>${tbl(['Prompt', 'Modo', 'Cómo se llega'], [
    ['Router&gt;', 'EXEC de usuario', 'modo inicial'], ['Router#', 'EXEC privilegiado', '<span class="mono">enable</span>'], ['Router(config)#', 'Configuración global', '<span class="mono">configure terminal</span>'],
    ['Router(config-if)#', 'Interfaz', '<span class="mono">interface g0/0</span>'], ['Router(config-router)#', 'RIP, OSPF o BGP', '<span class="mono">router rip</span> · <span class="mono">router ospf 1</span> · <span class="mono">router bgp 100</span>'], ['Router(config-rtr)#', 'RIPng u OSPFv3', '<span class="mono">ipv6 router rip infracom</span> · <span class="mono">ipv6 router ospf 1</span>']])}
    <p class="note"><span class="mono">exit</span> sube un nivel · <span class="mono">end</span> vuelve a # · <span class="mono">?</span> lista opciones · Tab completa · <span class="mono">do &lt;comando&gt;</span> ejecuta un comando de # desde configuración · Ctrl+Shift+6 interrumpe un «Translating…» · <span class="mono">show history</span>.</p></div>
  <div class="sect"><span class="eyebrow">Configuración básica</span>${tbl(['Comando', 'Para qué sirve'], [
    ['hostname R1', 'Nombre del router.'], ['no ip domain-lookup', 'Evita que una palabra mal escrita se quede «Translating…».'], ['interface g0/0', 'Entrar a una interfaz.'],
    ['ip address &lt;ip&gt; &lt;máscara&gt;', 'Asignar la IPv4.'], ['no shutdown', 'Encender la interfaz (vienen apagadas).'], ['interface loopback 2', 'Interfaz lógica siempre activa.'],
    ['copy run start', 'Guardar en NVRAM.'], ['erase startup-config · reload', 'Borrar lo guardado y reiniciar.']])}</div>
  <div class="sect"><span class="eyebrow">Verificación</span>${tbl(['Comando', 'Qué muestra'], [
    ['show ip interface brief', 'IP y estado up/down de cada interfaz. El primer comando a revisar.'], ['show running-config · show startup-config', 'Configuración actual · guardada.'],
    ['show ip route', 'Tabla de enrutamiento. «R … [120/2]»: distancia administrativa 120, métrica 2.'], ['show ip protocols', 'Protocolo activo, redes publicadas y vecinos.'],
    ['show interfaces g0/0', 'Detalle de la interfaz.'], ['ping · traceroute', '«!» respuesta, «.» sin respuesta, «U» inalcanzable.'], ['show version · show flash:', 'Equipo e IOS.'],
    ['show controllers', 'No simulado (seriales: DCE/DTE).']])}</div>
  <div class="sect"><span class="eyebrow">RIP (Actividad 6.1)</span>${tbl(['Comando', 'Detalle'], [
    ['router rip', 'Inicia RIP.'], ['version 1', 'Sin este comando IOS envía v1 y recibe v1 y v2.'], ['network 172.16.0.0', 'Red con clase, sin máscara. Solo redes conectadas.'],
    ['show ip rip database', 'Rutas que RIP conoce.'], ['debug ip rip · undebug all', 'Actualizaciones enviadas y recibidas en tiempo real.']])}
    <p class="note">Ejemplo R2 (sección 1, grupo 1): <span class="mono">router rip → version 1 → network 192.168.10.0 → network 192.168.30.0 → network 172.16.0.0</span>.</p></div>
  <div class="sect"><span class="eyebrow">OSPF (Actividad 6.2)</span>${tbl(['Comando', 'Detalle'], [
    ['router ospf 1', 'El ID de proceso es local.'], ['network &lt;red&gt; &lt;wildcard&gt; area 0', 'Wildcard, no máscara.'], ['router-id 1.1.1.1', 'Opcional en IPv4.'],
    ['show ip ospf neighbor', 'Vecinos: deben estar en FULL.'], ['show ip ospf interface [brief]', 'Interfaces en OSPF, área y costo.']])}
    <p class="note">Wildcard = 255.255.255.255 − máscara: /24 → 0.0.0.255 · /16 → 0.0.255.255 · /30 → 0.0.0.3.</p></div>
  <div class="sect"><span class="eyebrow">IPv6: RIPng y OSPFv3 (Actividades 6.3 y 6.4 · Topología 2 · Guía 4)</span>${tbl(['Comando', 'Detalle'], [
    ['ipv6 unicast-routing', 'Obligatorio en cada router: sin él no reenvía IPv6 ni ejecuta RIPng u OSPFv3 («% IPv6 routing not enabled»).'],
    ['ipv6 address 2001:ABCD:1435:A1::1/64', 'Dirección global con longitud de prefijo. La link-local FE80::… se genera sola.'],
    ['ipv6 rip infracom enable', 'RIPng se habilita por interfaz (no hay network). El nombre es local a cada router. Incluye las interfaces LAN.'],
    ['ipv6 router ospf 1 · router-id 1.1.1.1', 'Sin IPv4 en el router, el router ID se configura a mano (si no: %OSPFv3-4-NORTRID).'],
    ['ipv6 ospf 1 area 0', 'OSPFv3 también se habilita por interfaz.'],
    ['show ipv6 interface brief · show ipv6 route', 'Direcciones (global y link-local) · rutas «R … [120/2] via FE80::…» u «O … [110/2]».'],
    ['show ipv6 protocols · show ipv6 rip database · show ipv6 ospf neighbor', 'Interfaces de cada protocolo · rutas RIPng · vecinos OSPFv3 en FULL.'],
    ['ipv6 route …', 'No simulado (rutas estáticas IPv6).']])}
    <p class="note">Reglas de notación: se pueden omitir los ceros iniciales de cada grupo, y «::» reemplaza una sola secuencia de grupos en cero. En Windows: <span class="mono">ping 2002:abcd:1435:d1::15</span>.</p></div>
  <div class="sect"><span class="eyebrow">BGP (Actividad 6.5 · Topología 3 · Guía 5)</span>${tbl(['Comando', 'Detalle'], [
    ['router bgp &lt;ASN propio&gt;', 'Inicia BGP en tu sistema autónomo. Un router solo ejecuta un proceso BGP. En el laboratorio: R1 = 100, R2 = 200, R3 = 300.'],
    ['neighbor &lt;ip del vecino&gt; remote-as &lt;ASN del vecino&gt;', 'Un comando por vecino. La IP es la de la interfaz del vecino, en una red directamente conectada. remote-as es el AS del vecino, no el propio.'],
    ['network &lt;red&gt; mask &lt;máscara&gt;', 'Redes que el router anuncia. Deben estar en su tabla de enrutamiento con esa máscara exacta; si no, no se anuncian.'],
    ['show ip bgp summary', 'Vecinos, su AS y tiempo de sesión. Un número en la última columna = sesión Established; Idle o Active = no se estableció.'],
    ['show ip bgp', 'Tabla BGP: red, siguiente salto y Path (lista de AS). «*&gt;» marca el mejor camino.'],
    ['show ip route', 'Rutas BGP con código B y distancia administrativa 20: «B … [20/0]».'],
    ['clear ip bgp *', 'Reinicia todas las sesiones BGP del router.']])}
    <p class="note">Ejemplo R3 (AS 300): <span class="mono">router bgp 300 → neighbor &lt;IP de R2 G0/1&gt; remote-as 200 → network 192.168.40.0 mask 255.255.255.0 → network 192.168.50.0 mask 255.255.255.0</span>. En R1, la red 192.168.50.0 debe aparecer en <span class="mono">show ip bgp</span> con el Path «200 300».</p></div>
  <div class="sect"><span class="eyebrow">Orden de verificación</span><ol class="note" style="margin:0;padding-left:18px;color:var(--fg)">
    <li><b>Interfaces:</b> <span class="mono">show ip interface brief</span>, todas up/up. Si no, revisa el cable.</li>
    <li><b>Direcciones:</b> compáralas con la tabla (X y Y), también IP, máscara y gateway de los PCs.</li>
    <li><b>Conectividad local:</b> ping de cada PC a su gateway y entre routers vecinos.</li>
    <li><b>Tabla de enrutamiento:</b> <span class="mono">show ip route</span> en cada router, con todas las redes.</li>
    <li><b>Protocolo:</b> <span class="mono">show ip protocols</span>, <span class="mono">show ip ospf neighbor</span>, <span class="mono">show ip bgp summary</span>.</li>
    <li><b>Extremo a extremo:</b> ping entre las estaciones.</li></ol>
    <p class="note">No pases al siguiente paso hasta que el anterior esté correcto.</p></div>
  <div class="sect"><span class="eyebrow">Errores frecuentes</span>${tbl(['Síntoma', 'Causa probable', 'Solución'], [
    ['«administratively down»', 'Falta no shutdown.', 'no shutdown'], ['down/down', 'Cable desconectado o en el puerto equivocado, o el otro extremo apagado.', 'Revisar cable y puertos; no shutdown en ambos extremos.'],
    ['% Invalid input … \'^\'', 'Comando mal escrito o en el modo equivocado.', 'Revisar el prompt; usar ?.'], ['% Incomplete command', 'Faltan parámetros.', 'Comando seguido de ?.'],
    ['Se queda «Translating…»', 'Intenta resolver la palabra como dominio.', 'Ctrl+Shift+6; no ip domain-lookup.'], ['% … overlaps with …', 'Dos interfaces del mismo router en la misma red.', 'Revisar la tabla y X, Y.'],
    ['El PC no hace ping a su gateway', 'IP, máscara o gateway del PC incorrectos.', 'ipconfig y comparar con la tabla.'], ['Todos los LED verdes, pero el PC no llega a su gateway', 'Si el switch está separado en VLAN (supuesto de la simulación): el PC y su router están en grupos distintos.', 'Conectar el PC en un puerto del mismo grupo que su router; arp -a en el PC muestra si el gateway respondió.'], ['LED del switch en ámbar', 'Spanning tree: el puerto acaba de conectarse (unos 30 s) o está bloqueado por un bucle.', 'Esperar a que se ponga verde con el reloj en marcha (o pulsar Paso); quitar el cable que une dos puertos del mismo grupo.'], ['«.!!!!»', 'Resolución ARP del primer paquete.', 'Es normal; repetir el ping.'],
    ['PCs sin comunicación antes del enrutamiento', 'Comportamiento esperado.', 'Configurar el protocolo.'], ['Faltan redes en show ip route', 'Falta un network o está mal escrito.', 'show ip protocols en cada router.'],
    ['RIP no intercambia rutas', 'Versiones diferentes, o network con máscara.', 'Misma versión; red con clase.'], ['OSPF no forma vecinos', 'Se escribió la máscara en vez de la wildcard, o área diferente.', 'Wildcard y area 0 en todos.'],
    ['BGP: la sesión no se establece (Idle / Active)', 'La IP del neighbor no es la de la interfaz del vecino, remote-as no coincide con su AS, o la interfaz está apagada.', 'ping al vecino primero; revisar neighbor y remote-as en ambos extremos.'],
    ['BGP: una red no se anuncia', 'La red o la máscara del network no coinciden exactamente con la tabla de enrutamiento.', 'show ip route y network … mask con la máscara exacta.'],
    ['BGP: sesiones arriba pero el ping falla', 'Falta un network en algún router: no hay ruta de regreso.', 'show ip bgp en cada router: deben estar todas las redes.'],
    ['La configuración se perdió al reiniciar', 'No se guardó.', 'copy running-config startup-config']].map(r => r.map((c, i) => i === 0 ? c : c)))}</div>`;
}
