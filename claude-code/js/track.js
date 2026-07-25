'use strict';

// Geometría de la pista y los pits + pintado del fondo estático.
// El fondo se dibuja en un canvas offscreen (bg) solo cuando cambia el
// layout; el loop lo copia entero cada frame.

// La pista es un rectángulo redondeado: rectas en los cuatro lados y
// curvas pronunciadas en las esquinas. *_RX/*_RY son semiextensiones.
let W, H, CX, CY, OUTER_RX, OUTER_RY, TRACK_W, INNER_RX, INNER_RY, CORNER_R, CORNER_R_IN;
const PIT = {};
const bg = document.createElement('canvas');

function layout() {
  W = canvas.width = window.innerWidth;
  H = canvas.height = window.innerHeight;

  const T = CFG.pista;
  const mTop = T.margenSuperiorPx, mBot = T.margenInferiorPx, mX = T.margenLateralPx;
  CX = W / 2;
  CY = mTop + (H - mTop - mBot) / 2;
  OUTER_RX = Math.max((W - 2 * mX) / 2, 260);
  OUTER_RY = Math.max((H - mTop - mBot) / 2, 180);
  TRACK_W = Math.round(Math.min(T.anchoMaxPx, Math.max(T.anchoMinPx, Math.min(OUTER_RX, OUTER_RY) * T.anchoFactor)));
  INNER_RX = OUTER_RX - TRACK_W;
  INNER_RY = OUTER_RY - TRACK_W;
  CORNER_R = Math.round(Math.min(T.radioEsquinaMaxPx, Math.min(OUTER_RX, OUTER_RY) * T.radioEsquinaFactor));
  CORNER_R_IN = Math.max(CORNER_R - TRACK_W, 34);

  // Calle de pits: carril único paralelo a la recta de abajo, separado por
  // una franja de pasto, con ramas diagonales de entrada y salida que se
  // funden con el asfalto de la pista (interrumpen el pianito en las bocas).
  const laneH = CFG.pits.anchoCarrilPx, laneSep = CFG.pits.separacionPastoPx;
  PIT.y2 = CY + INNER_RY - laneSep;
  PIT.y1 = PIT.y2 - laneH;
  PIT.shift = CFG.pits.anchoRamaPx;    // ancho horizontal de cada rama
  PIT.rampEndY = CY + INNER_RY + 34;   // las ramas entran al asfalto de la pista
  const maxHalf = INNER_RX - CORNER_R_IN - 40;
  const half = Math.max(120, Math.min(CFG.pits.largoMaxMedioCarrilPx, maxHalf - 90));
  PIT.x1 = CX - half;
  PIT.x2 = CX + half;
  PIT.padX1 = CX - 85;
  PIT.padX2 = CX + 85;
  PIT.padY1 = PIT.y1 - 44;
  PIT.pumpX = CX;
  PIT.pumpY = PIT.y1 - 8;
  PIT.stopX = CX;
  PIT.stopY = (PIT.y1 + PIT.y2) / 2;

  bg.width = W;
  bg.height = H;
  paintBackground();

  // Redimensionar borra las huellas: arrancamos el trazo de cero
  marks.width = W;
  marks.height = H;
  lastWheels = null;

  car.x = Math.min(Math.max(car.x, 40), W - 40);
  car.y = Math.min(Math.max(car.y, 40), H - 40);
}

// ---------- Superficies ----------
// Distancia con signo a un rectángulo redondeado centrado en (CX, CY)
function insideRR(x, y, hx, hy, r) {
  const qx = Math.abs(x - CX) - (hx - r);
  const qy = Math.abs(y - CY) - (hy - r);
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(ox, oy) - r <= 0;
}

function onRoad(x, y) {
  if (insideRR(x, y, OUTER_RX, OUTER_RY, CORNER_R) && !insideRR(x, y, INNER_RX, INNER_RY, CORNER_R_IN)) return true;
  if (x >= PIT.x1 && x <= PIT.x2 && y >= PIT.y1 && y <= PIT.y2) return true;
  if (x >= PIT.padX1 && x <= PIT.padX2 && y >= PIT.padY1 && y <= PIT.y1) return true;
  // Ramas diagonales de entrada y salida (45°)
  if (y >= PIT.y1 && y <= PIT.rampEndY) {
    const off = y - PIT.y1;
    if (x >= PIT.x1 - off && x <= PIT.x1 - off + PIT.shift) return true;
    if (x <= PIT.x2 + off && x >= PIT.x2 + off - PIT.shift) return true;
  }
  return false;
}

// ---------- Fondo estático (se pinta en cada layout) ----------
function paintBackground() {
  const b = bg.getContext('2d');
  const rnd = mulberry32(42); // mismo paisaje en cada repintada

  // Pradera
  b.fillStyle = '#8FD49B';
  b.fillRect(0, 0, W, H);
  b.fillStyle = 'rgba(64, 158, 89, 0.22)';
  for (let i = 0; i < 30; i++) {
    const x = rnd() * W, y = rnd() * H, r = 30 + rnd() * 70;
    b.beginPath();
    b.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2);
    b.fill();
  }

  // Asfalto (anillo rectangular con esquinas redondeadas)
  b.fillStyle = '#777D99';
  b.beginPath();
  rrSubpath(b, OUTER_RX, OUTER_RY, CORNER_R);
  rrSubpath(b, INNER_RX, INNER_RY, CORNER_R_IN);
  b.fill('evenodd');

  // Pianitos
  drawKerb(b, OUTER_RX, OUTER_RY, CORNER_R);
  drawKerb(b, INNER_RX, INNER_RY, CORNER_R_IN);

  // Platea del surtidor (debajo del carril para empalmar sin junta)
  b.fillStyle = '#A6ADC4';
  roundRect(b, PIT.padX1, PIT.padY1, PIT.padX2 - PIT.padX1, PIT.y1 - PIT.padY1 + 10, 12);
  b.fill();

  // Calle de pits: ramas diagonales + carril recto. Se dibujan DESPUÉS de
  // los pianitos: las ramas los interrumpen en las bocas, como una
  // bifurcación de verdad.
  const run = PIT.rampEndY - PIT.y1;
  b.fillStyle = '#8B92AB';
  b.beginPath(); // rama de entrada (izquierda)
  b.moveTo(PIT.x1, PIT.y1);
  b.lineTo(PIT.x1 + PIT.shift, PIT.y1);
  b.lineTo(PIT.x1 + PIT.shift - run, PIT.rampEndY);
  b.lineTo(PIT.x1 - run, PIT.rampEndY);
  b.closePath();
  b.fill();
  b.beginPath(); // rama de salida (derecha)
  b.moveTo(PIT.x2 - PIT.shift, PIT.y1);
  b.lineTo(PIT.x2, PIT.y1);
  b.lineTo(PIT.x2 + run, PIT.rampEndY);
  b.lineTo(PIT.x2 + run - PIT.shift, PIT.rampEndY);
  b.closePath();
  b.fill();
  b.fillRect(PIT.x1, PIT.y1, PIT.x2 - PIT.x1, PIT.y2 - PIT.y1);

  // Bordes pintados del carril (cortados en la platea y en las ramas)
  b.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  b.lineWidth = 3;
  b.beginPath();
  b.moveTo(PIT.x1 + PIT.shift, PIT.y1 + 3);
  b.lineTo(PIT.padX1 - 8, PIT.y1 + 3);
  b.moveTo(PIT.padX2 + 8, PIT.y1 + 3);
  b.lineTo(PIT.x2 - PIT.shift, PIT.y1 + 3);
  b.moveTo(PIT.x1 + PIT.shift, PIT.y2 - 3);
  b.lineTo(PIT.x2 - PIT.shift, PIT.y2 - 3);
  b.stroke();
  b.fillStyle = 'rgba(255, 255, 255, 0.9)';
  b.font = '900 15px Nunito, sans-serif';
  b.textAlign = 'left';
  b.fillText('PITS', PIT.x1 + PIT.shift + 12, PIT.stopY + 5);

  // Línea central punteada de la pista
  b.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  b.lineWidth = 4;
  b.setLineDash([22, 18]);
  b.beginPath();
  rrSubpath(b, OUTER_RX - TRACK_W / 2, OUTER_RY - TRACK_W / 2, CORNER_R - TRACK_W / 2);
  b.stroke();
  b.setLineDash([]);

  // Línea de largada cuadriculada en la recta de abajo
  const cell = 13;
  const startTop = CY + INNER_RY;
  for (let row = 0; row * cell < TRACK_W; row++) {
    for (let col = 0; col < 2; col++) {
      b.fillStyle = (row + col) % 2 === 0 ? '#FFFFFF' : '#4D5270';
      b.fillRect(CX - cell + col * cell, startTop + row * cell, cell, Math.min(cell, TRACK_W - row * cell));
    }
  }

  // Flores en el pasto
  const petals = ['#FF9FB5', '#FFE066', '#FFFFFF'];
  const flowers = Math.round((W * H) / 9000);
  for (let i = 0; i < flowers; i++) {
    const x = 20 + rnd() * (W - 40);
    const y = 20 + rnd() * (H - 40);
    if (onRoad(x, y)) continue;
    if (x > PIT.padX1 - 20 && x < PIT.padX2 + 20 && y > PIT.padY1 - 30 && y < PIT.y2) continue;
    b.fillStyle = petals[i % petals.length];
    b.beginPath();
    b.arc(x, y, 2.8, 0, Math.PI * 2);
    b.fill();
    b.fillStyle = '#FF9E2C';
    b.beginPath();
    b.arc(x, y, 1.2, 0, Math.PI * 2);
    b.fill();
  }

  // Sol sonriente (en el rincón, fuera de la pista rectangular)
  drawSun(b, 85, 85, 34);

  // Arbolitos en los rincones de pasto
  [
    [70, H - 70], [150, H - 38],
    [W - 70, H - 70], [W - 160, H - 36],
    [W - 80, 120], [W - 150, 70],
  ].forEach(([x, y]) => drawTree(b, x, y));
}

// Subtrazado de rectángulo redondeado centrado en (CX, CY)
function rrSubpath(c, hx, hy, r) {
  if (c.roundRect) c.roundRect(CX - hx, CY - hy, hx * 2, hy * 2, r);
  else c.rect(CX - hx, CY - hy, hx * 2, hy * 2);
}

// Pianito: trazo blanco continuo + trazo coral punteado encima
function drawKerb(c, hx, hy, r) {
  c.lineWidth = 8;
  c.setLineDash([]);
  c.strokeStyle = '#FFFFFF';
  c.beginPath();
  rrSubpath(c, hx, hy, r);
  c.stroke();
  c.strokeStyle = '#F2837B';
  c.setLineDash([16, 16]);
  c.beginPath();
  rrSubpath(c, hx, hy, r);
  c.stroke();
  c.setLineDash([]);
}

function drawSun(c, x, y, r) {
  c.strokeStyle = '#FFB703';
  c.lineWidth = 4;
  c.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6));
    c.lineTo(x + Math.cos(a) * (r + 16), y + Math.sin(a) * (r + 16));
    c.stroke();
  }
  c.fillStyle = '#FFD93D';
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#A86E1B';
  c.beginPath();
  c.arc(x - 13, y - 8, 4, 0, Math.PI * 2);
  c.arc(x + 13, y - 8, 4, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#A86E1B';
  c.lineWidth = 3.5;
  c.beginPath();
  c.arc(x, y + 4, 16, 0.25 * Math.PI, 0.75 * Math.PI);
  c.stroke();
}

function drawTree(c, x, y) {
  c.fillStyle = 'rgba(0, 0, 0, 0.10)';
  c.beginPath();
  c.ellipse(x + 3, y + 8, 18, 7, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#A8743F';
  c.fillRect(x - 3, y - 8, 6, 16);
  c.fillStyle = '#5FBC76';
  c.beginPath();
  c.arc(x, y - 22, 17, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#4DAE66';
  c.beginPath();
  c.arc(x - 12, y - 14, 12, 0, Math.PI * 2);
  c.arc(x + 12, y - 14, 12, 0, Math.PI * 2);
  c.fill();
}
