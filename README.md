# NETLAB · La Jaula

Ensayo en 3D de la jaula del **Laboratorio 4** de Infraestructura de Comunicaciones (Uniandes).
El estudiante cablea la topología, entra por consola con PuTTY, configura los routers con comandos
de IOS y ve a los protocolos descubrir la red. Cubre las cinco actividades del laboratorio:

| Actividad | Topología | Guía |
|---|---|---|
| 6.1 RIPv1 · 6.2 OSPF | Topología 1 (IPv4, PC-1 y PC-2) | Guía 3 |
| 6.3 RIPng · 6.4 OSPFv3 | Topología 2 (solo IPv6) | Guía 4 |
| 6.5 BGP | Topología 3 (AS 100/200/300, tres PCs) | Guía 5 |

Además, el reto **Jaula rota** (Topología 1) para practicar diagnóstico.

## Correr

```bash
npm install
npm run dev      # servidor de desarrollo
npm test         # pruebas del motor (node:test, sin navegador)
npm run build    # sitio estático en dist/ (se puede servir desde cualquier carpeta)
```

## Estructura

```
src/
  engine/          simulador puro (sin DOM): es la única fuente de verdad
    world.js       estado global W e init(X, Y)
    topology.js    Topologías 1, 2 y 3: direccionamiento esperado (X = sección, Y = grupo)
    cabling.js     cables, capa 1, estado de interfaces, syslog
    routing.js     tabla de enrutamiento
    rip.js         RIPv1/v2 (Bellman-Ford en rondas de 30 s)
    ospf.js        OSPF de un área: DR/BDR, LSA, Dijkstra
    clock.js       reloj de la simulación
    packets.js     ARP (con proxy ARP), ICMP, ping, traceroute/tracert
    bgp.js         BGP-4: sesiones eBGP, AS_PATH, prevención de bucles, DA 20
    ipv6/          IPv6: direcciones, tabla, RIPng, OSPFv3, ND, Router Advertisement
    ios/           CLI de IOS: modos, comandos, show, Tab
    challenge.js   Jaula rota: fallas tomadas de la Referencia rápida
    index.js       API pública (import * as NET)
  scene/index.js   jaula 3D (Three.js): solo lee el estado del motor
  ui/              paneles: guía, reto, terminal/PuTTY, red y protocolo, referencia
  main.js          arranque
test/engine.test.js
```

Regla: toda lógica de red vive en `src/engine/`. La escena y los paneles solo leen `NET.W`
y llaman a la API; nunca deciden si algo funciona.

## Supuestos sobre el laboratorio real

- Columnas de la jaula (izquierda → derecha): switches, routers, patch panel A–D, patch panel E–H, PCs de los puestos.
- PC-1 en la toma B05 (COM4), PC-2 en F05 (COM3) y PC-0 (solo Topología 3) en D05 (COM5); el cable de consola va directo del PC al router. **La toma y el COM de PC-0 son una suposición: confirmar con el monitor.**
- Routers Cisco 2911 con G0/0–G0/2. En los diagramas oficiales hay un switch 2960 entre cada router y su PC; aquí la LAN del router llega directo a la toma del PC (equivalente para el enrutamiento).
- Pruebas con un estudiante simulado: `qa/BUGS.md` y `qa/UX_REPORT.md` (9 rondas).
- Auto-MDIX: no se distingue cable directo de cruzado.
