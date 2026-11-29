# NETLAB · La Jaula

Ensayo en 3D de la jaula del **Laboratorio 4** de Infraestructura de Comunicaciones (Uniandes).
El estudiante cablea la Topología 1, entra por consola con PuTTY, configura los routers con comandos
de IOS, ve a RIP y OSPF descubrir la red, y practica diagnóstico en el reto **Jaula rota**.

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
    topology.js    Topología 1, direccionamiento esperado (X = sección, Y = grupo)
    cabling.js     cables, capa 1, estado de interfaces, syslog
    routing.js     tabla de enrutamiento
    rip.js         RIPv1/v2 (Bellman-Ford en rondas de 30 s)
    ospf.js        OSPF de un área: DR/BDR, LSA, Dijkstra
    clock.js       reloj de la simulación
    packets.js     ARP, ICMP, ping, traceroute/tracert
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
- PC-1 en la toma B05 (COM4) y PC-2 en F05 (COM3); el cable de consola va directo del PC al router.
- Routers Cisco 2911 con G0/0–G0/2; los switches no se usan en la Topología 1.
- Auto-MDIX: no se distingue cable directo de cruzado.
