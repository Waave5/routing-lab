// ------------------------------------------------------------------ "¿Cómo se usa?" walkthrough
// Shown on the first visit and from the header button. Five short steps, one per screen.
import { $ } from './util.js';

const KEY = 'netlab.onboarded.v1';
const STEPS = [
  {
    t: '¿Qué es esto?',
    b: `<p>Una réplica de la jaula del <b>Laboratorio 4</b> para ensayar antes de ir: cablear, entrar por consola y configurar RIP, OSPF, RIPng, OSPFv3 o BGP en tres routers Cisco.</p>
        <p>Los errores se comportan como en la jaula real: si algo no funciona aquí, tampoco funcionaría allá. Las pocas cosas que son supuestos (por ejemplo, cómo viene configurado el switch) están marcadas así y resumidas en «Qué simula este prototipo», en la pestaña Guía.</p>
        <p class="note">Dos modos: <b>Laboratorio guiado</b> (lo montas desde cero) y <b>Jaula rota</b> (otro grupo lo dejó mal y tú encuentras las fallas).</p>`,
  },
  {
    t: '1 · Topología, sección y grupo',
    b: `<p>En la pestaña <b>Guía</b> elige la <b>topología</b> (1: IPv4 con RIP u OSPF · 2: IPv6 con RIPng u OSPFv3 · 3: BGP) y la <b>actividad</b>. También puedes cambiarla desde el selector de arriba a la izquierda (<b>Laboratorio 4 · Topología …</b>).</p>
        <p>Escribe tu <b>Sección (X)</b> y tu <b>Grupo (Y)</b> y pulsa <b>Aplicar</b>. De esos dos números salen todas tus direcciones IP.</p>
        <p>Luego llena la <b>tabla de direccionamiento</b> y pulsa <b>Comprobar tabla</b>. Ojo: «YX» es el grupo seguido de la sección (Y=12, X=3 → 123), no una multiplicación.</p>`,
  },
  {
    t: '2 · Cablea en la jaula 3D',
    b: `<p>Arriba a la izquierda elige el cable: <b>Directo</b> o <b>Cruzado</b> (UTP) para unir puertos de red, y <b>Consola</b> para entrar al router. Haz clic en un puerto y luego en el otro extremo: queda conectado.</p>
        <p>Los routers se unen entre sí de puerto a puerto. Cada LAN pasa por el <b>switch SW5</b>: router → switch, y switch → toma del PC en el patch panel. En esta simulación sus puertos vienen en tres grupos (VLAN 10, 20 y 30; es un supuesto, confírmalo con el monitor): el router y el PC de una LAN van en el mismo grupo. Al conectar, el LED del switch pasa unos segundos en ámbar (spanning tree) antes de ponerse verde; eso ocurre con el reloj en marcha (o con el botón Paso).</p>
        <p>Usa los botones <b>Switches</b>, <b>Routers</b> y <b>Patch panel</b> para acercarte. Arrastra para girar, rueda para hacer zoom. Pasa el mouse sobre un puerto para ver su nombre.</p>
        <p class="note">Para quitar un cable, haz clic sobre él y pulsa <b>Desconectar</b>. El LED verde indica que hay enlace.</p>`,
  },
  {
    t: '3 · Entra por consola',
    b: `<p>Elige <b>Consola (RJ-45 ↔ DB-9)</b>. Haz clic en el <b>puerto serial del PC</b> (botón <b>Puestos</b>) y luego en el puerto <b>CONSOLE</b> celeste del router.</p>
        <p>Abre la pestaña <b>Terminal → PuTTY</b>. Escribe el <b>COM</b> que aparece en el Administrador de dispositivos, velocidad 9600, pulsa <b>Open</b> y luego <b>Enter</b> para despertar la consola.</p>
        <p class="note">Sin cable de consola, PuTTY no muestra nada (igual que en la vida real): el simulador te avisa con un recuadro rojo.</p>`,
  },
  {
    t: '4 · Configura y prueba',
    b: `<p>En PuTTY escribe comandos de IOS (<span class="mono">enable</span>, <span class="mono">conf t</span>, <span class="mono">int g0/0</span>…). <span class="mono">?</span> muestra las opciones y Tab completa.</p>
        <p>En <b>Configuración IP</b> pones la IP del PC, y en <b>Símbolo del sistema</b> haces <span class="mono">ping</span>, <span class="mono">tracert</span> e <span class="mono">ipconfig</span>.</p>
        <p class="note">El reloj de la simulación avanza solo (<b>⏸ Pausar</b> lo detiene, <b>Paso</b> avanza 30 s, una ronda de RIP). La Guía marca tus pasos y <b>Red y protocolo</b> muestra lo que aprende cada router.</p>`,
  },
];

let i = 0;
function paint() {
  const s = STEPS[i], d = $('#onb');
  d.querySelector('.onb-body').innerHTML = `<span class="eyebrow">Cómo se usa · ${i + 1} de ${STEPS.length}</span><h2>${s.t}</h2>${s.b}`;
  d.querySelector('#onbPrev').disabled = i === 0;
  d.querySelector('#onbNext').textContent = i === STEPS.length - 1 ? 'Empezar' : 'Siguiente';
  d.querySelector('.onb-dots').innerHTML = STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
}
export function openOnboarding() { i = 0; paint(); const d = $('#onb'); if (!d.open) d.showModal(); }
function close() { const d = $('#onb'); if (d.open) d.close(); try { localStorage.setItem(KEY, '1'); } catch { /* private mode: show again next time */ } }
export function initOnboarding() {
  const d = $('#onb');
  d.addEventListener('click', e => {
    if (e.target.id === 'onbNext') { if (i === STEPS.length - 1) close(); else { i++; paint(); } }
    else if (e.target.id === 'onbPrev') { if (i > 0) { i--; paint(); } }
    else if (e.target.id === 'onbSkip' || e.target === d) close();
  });
  d.addEventListener('cancel', () => close());
  $('#helpBtn').addEventListener('click', openOnboarding);
  let seen = false; try { seen = localStorage.getItem(KEY) === '1'; } catch { /* ignore */ }
  if (!seen && !/[?&]nointro\b/.test(location.search)) openOnboarding();
}
