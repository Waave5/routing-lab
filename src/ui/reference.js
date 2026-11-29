import { $, U } from './util.js';

// ------------------------------------------------------------------ Referencia tab (resumen de la Referencia rápida del Lab 4, partes IPv4)
export function renderRef() {
  const tbl = (head, rows) => `<div class="tblwrap"><table><thead><tr>${head.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i === 0 ? 'mono' : ''}" style="white-space:normal">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  $('#pane-ref').innerHTML = `
  <div class="sect"><span class="eyebrow">Referencia rápida · Laboratorio 4</span><h2>Comandos y solución de problemas</h2>
    <p class="note">Resumen de la parte IPv4 de la Referencia rápida del curso. Todo lo de esta pestaña funciona en la consola del simulador, salvo lo marcado «no simulado».</p></div>
  <div class="sect"><span class="eyebrow">Modos de la CLI</span>${tbl(['Prompt', 'Modo', 'Cómo se llega'], [
    ['Router&gt;', 'EXEC de usuario', 'modo inicial'], ['Router#', 'EXEC privilegiado', '<span class="mono">enable</span>'], ['Router(config)#', 'Configuración global', '<span class="mono">configure terminal</span>'],
    ['Router(config-if)#', 'Interfaz', '<span class="mono">interface g0/0</span>'], ['Router(config-router)#', 'RIP u OSPF', '<span class="mono">router rip</span> · <span class="mono">router ospf 1</span>']])}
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
  <div class="sect"><span class="eyebrow">Orden de verificación</span><ol class="note" style="margin:0;padding-left:18px;color:var(--fg)">
    <li><b>Interfaces:</b> <span class="mono">show ip interface brief</span>, todas up/up. Si no, revisa el cable.</li>
    <li><b>Direcciones:</b> compáralas con la tabla (X y Y), también IP, máscara y gateway de los PCs.</li>
    <li><b>Conectividad local:</b> ping de cada PC a su gateway y entre routers vecinos.</li>
    <li><b>Tabla de enrutamiento:</b> <span class="mono">show ip route</span> en cada router, con todas las redes.</li>
    <li><b>Protocolo:</b> <span class="mono">show ip protocols</span>, <span class="mono">show ip ospf neighbor</span>.</li>
    <li><b>Extremo a extremo:</b> ping entre las estaciones.</li></ol>
    <p class="note">No pases al siguiente paso hasta que el anterior esté correcto.</p></div>
  <div class="sect"><span class="eyebrow">Errores frecuentes</span>${tbl(['Síntoma', 'Causa probable', 'Solución'], [
    ['«administratively down»', 'Falta no shutdown.', 'no shutdown'], ['down/down', 'Cable desconectado o en el puerto equivocado, o el otro extremo apagado.', 'Revisar cable y puertos; no shutdown en ambos extremos.'],
    ['% Invalid input … \'^\'', 'Comando mal escrito o en el modo equivocado.', 'Revisar el prompt; usar ?.'], ['% Incomplete command', 'Faltan parámetros.', 'Comando seguido de ?.'],
    ['Se queda «Translating…»', 'Intenta resolver la palabra como dominio.', 'Ctrl+Shift+6; no ip domain-lookup.'], ['% … overlaps with …', 'Dos interfaces del mismo router en la misma red.', 'Revisar la tabla y X, Y.'],
    ['El PC no hace ping a su gateway', 'IP, máscara o gateway del PC incorrectos.', 'ipconfig y comparar con la tabla.'], ['«.!!!!»', 'Resolución ARP del primer paquete.', 'Es normal; repetir el ping.'],
    ['PCs sin comunicación antes del enrutamiento', 'Comportamiento esperado.', 'Configurar el protocolo.'], ['Faltan redes en show ip route', 'Falta un network o está mal escrito.', 'show ip protocols en cada router.'],
    ['RIP no intercambia rutas', 'Versiones diferentes, o network con máscara.', 'Misma versión; red con clase.'], ['OSPF no forma vecinos', 'Se escribió la máscara en vez de la wildcard, o área diferente.', 'Wildcard y area 0 en todos.'],
    ['La configuración se perdió al reiniciar', 'No se guardó.', 'copy running-config startup-config']].map(r => r.map((c, i) => i === 0 ? c : c)))}</div>`;
}
