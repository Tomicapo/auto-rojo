'use strict';

// Utilidades compartidas — funciones puras y constantes, sin estado de juego.

const PX_TO_KMH = 25;       // 1 px/frame (a 60fps) ≈ 25 km/h
const M_PER_PX = 0.1157;    // metros recorridos por píxel

// PRNG con semilla: misma secuencia en cada corrida
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
}

// Caja automática de 4 marchas: divide el rango de velocidad en bandas
// iguales. Devuelve la marcha (ix: 0..3) y cuánto de la banda va recorrido
// (frac: 0..1). La usan el sonido del motor y el indicador del tablero.
function autoGear(spdPxF, maxPx) {
  const band = Math.max(maxPx / 4, 0.8);
  const ix = Math.min(3, Math.floor(spdPxF / band));
  return { ix, frac: (spdPxF - ix * band) / band };
}
