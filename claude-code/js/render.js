'use strict';

// Dibujo por frame en el canvas visible: auto, surtidor, nubes, guiño del sol.
// El fondo estático vive en track.js (canvas offscreen bg).

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// ---------- Guiño del sol ----------
// Cada 10 a 30 segundos (al azar) el sol cierra el ojo derecho en un
// arquito sonriente y se le colorea el cachete. Se dibuja sobre el fondo
// estático: tapa el ojo pintado y lo redibuja según cuánto esté abierto.
const WINK_SEG = 0.55;
let sunWinkAt = 10 + Math.random() * 20;

function drawSunWink() {
  if (t > sunWinkAt + WINK_SEG) sunWinkAt = t + 10 + Math.random() * 20;
  const p = (t - sunWinkAt) / WINK_SEG;
  if (p < 0 || p > 1) return;
  const open = p < 0.2 ? 1 - p / 0.2 : p > 0.8 ? (p - 0.8) / 0.2 : 0; // cierra, aguanta, abre
  const ex = SUN.x + 13, ey = SUN.y - 8;

  ctx.save();
  ctx.fillStyle = '#FFD93D'; // tapa el ojo del fondo
  ctx.beginPath();
  ctx.arc(ex, ey, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 130, 150, ${0.55 * (1 - open)})`; // cachete
  ctx.beginPath();
  ctx.ellipse(SUN.x + 20, SUN.y + 5, 6, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  if (open > 0.15) {
    ctx.fillStyle = '#A86E1B';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 4, 4 * open, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#A86E1B';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ex, ey - 3, 5, 0.2 * Math.PI, 0.8 * Math.PI); // ojo cerrado: ‿
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- Huellas de derrape ----------
// Van en su propia capa (entre el fondo y el auto) para poder desvanecerlas
// solas: si se pintaran sobre bg habría que repintar el pasto entero.
const marks = document.createElement('canvas');
let lastWheels = null; // dónde estaban las ruedas traseras el frame anterior
let lastFadeT = 0;

// Ruedas traseras en coordenadas del mundo: [xIzq, yIzq, xDer, yDer]
function rearWheels() {
  const c = Math.cos(car.h), s = Math.sin(car.h);
  const bx = car.x - c * CAR_H * 0.3, by = car.y - s * CAR_H * 0.3; // eje trasero
  const ox = -s * CAR_W * 0.38, oy = c * CAR_W * 0.38;              // media trocha
  return [bx - ox, by - oy, bx + ox, by + oy];
}

function updateSkidMarks() {
  const HU = CFG.huellas;
  const m = marks.getContext('2d');

  // Desvanecido: destination-out le come opacidad solo a esta capa, así la
  // pista no termina toda negra después de un rato de derrapes.
  if (t - lastFadeT > HU.desvanecerCadaSeg) {
    m.globalCompositeOperation = 'destination-out';
    m.fillStyle = `rgba(0, 0, 0, ${HU.desvanecerCantidad})`;
    m.fillRect(0, 0, marks.width, marks.height);
    m.globalCompositeOperation = 'source-over';
    lastFadeT = t;
  }

  const w = rearWheels();
  const slip = Math.abs(slipLat);
  if (lastWheels && slip > HU.umbralSlipPxF) {
    const alpha = Math.min(1, (slip - HU.umbralSlipPxF) / HU.umbralSlipPxF) * HU.opacidadMax;
    // Goma quemada en el asfalto, tierra levantada en el pasto
    m.strokeStyle = onRoad(car.x, car.y)
      ? `rgba(26, 26, 34, ${alpha})`
      : `rgba(124, 92, 52, ${alpha})`;
    m.lineWidth = HU.anchoPx;
    m.lineCap = 'round';
    m.beginPath();
    m.moveTo(lastWheels[0], lastWheels[1]);
    m.lineTo(w[0], w[1]);
    m.moveTo(lastWheels[2], lastWheels[3]);
    m.lineTo(w[2], w[3]);
    m.stroke();
  }
  lastWheels = w;
}

// ---------- Chispas del derrape ----------
// Salen de las ruedas de atrás mientras derrapan sobre el asfalto, más
// cuanto más desliza. Arrancan con parte de la velocidad del auto, se abren
// al azar, frenan y se apagan: de amarillo a naranja, con un halo que brilla.
const sparks = [];
let sparkDebt = 0; // fracción de chispa acumulada entre frames

function updateSparks(dt) {
  const CH = CFG.chispas;
  const over = Math.abs(slipLat) - CH.umbralSlipPxF;
  if (over > 0 && onRoad(car.x, car.y)) {
    sparkDebt += Math.min(over * CH.porSlip, CH.maxPorFrame) * dt;
    const w = rearWheels();
    while (sparkDebt >= 1 && sparks.length < CH.maxChispas) {
      sparkDebt -= 1;
      const side = Math.random() < 0.5 ? 0 : 2;
      const a = Math.random() * Math.PI * 2, s = Math.random() * CH.velocidadPxF;
      const k = 0.3 + Math.random() * 0.5;
      const life = CH.vidaSeg * (0.5 + Math.random());
      sparks.push({ x: w[side], y: w[side + 1], vx: car.vx * k + Math.cos(a) * s, vy: car.vy * k + Math.sin(a) * s, life, max: life });
    }
  }
  if (sparkDebt > 1) sparkDebt = 1;

  if (!sparks.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.2;
  ctx.shadowBlur = 6;
  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    p.life -= dt / 60;
    if (p.life <= 0) { sparks.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    const drag = Math.pow(0.9, dt);
    p.vx *= drag; p.vy *= drag;
    const f = p.life / p.max; // 1 recién nacida → 0 apagada
    const col = `hsla(${18 + 34 * f}, 100%, ${52 + 14 * f}%, ${Math.min(1, f * 1.6)})`;
    ctx.strokeStyle = col;
    ctx.shadowColor = col;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.vx * 2.5, p.y - p.vy * 2.5); // estela en la dirección en que vuela
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- Nubes (animadas) ----------
const clouds = [
  { x: 220, y: 58, s: 1.0, v: 0.10 },
  { x: 690, y: 38, s: 0.75, v: 0.06 },
  { x: 1010, y: 92, s: 1.2, v: 0.08 },
];

function drawClouds(dt) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  for (const cl of clouds) {
    cl.x += cl.v * dt;
    if (cl.x > W + 90) cl.x = -90;
    const { x, y, s } = cl;
    ctx.beginPath();
    ctx.arc(x, y, 18 * s, 0, Math.PI * 2);
    ctx.arc(x + 22 * s, y + 4 * s, 14 * s, 0, Math.PI * 2);
    ctx.arc(x - 22 * s, y + 5 * s, 13 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------- Surtidor de nafta ----------
function drawPump() {
  const { pumpX: x, pumpY: y } = PIT;
  ctx.save();
  ctx.translate(x, y);

  // Sombra
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 18, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mientras carga, el surtidor "respira" apenas (animación simpática y sutil)
  const squish = refueling ? Math.abs(Math.sin(t * 5)) * 0.06 : 0;
  ctx.scale(1 + squish * 0.5, 1 - squish);

  // Cuerpo
  ctx.fillStyle = '#F25C78';
  roundRect(ctx, -14, -38, 28, 38, 7);
  ctx.fill();
  ctx.fillStyle = '#D94A66';
  roundRect(ctx, -14, -38, 28, 8, 7);
  ctx.fill();

  // Carita en la pantalla
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, -9, -28, 18, 13, 4);
  ctx.fill();
  ctx.fillStyle = '#3F435E';
  ctx.beginPath();
  ctx.arc(-4, -23, 1.6, 0, Math.PI * 2);
  ctx.arc(4, -23, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3F435E';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (refueling) ctx.arc(0, -20.5, 3.4, 0.15 * Math.PI, 0.85 * Math.PI); // sonrisa grande
  else ctx.arc(0, -21, 2.6, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();

  // Manguera
  ctx.strokeStyle = '#3F435E';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(14, -18);
  ctx.quadraticCurveTo(26, -14, 25, -2);
  ctx.stroke();
  ctx.fillStyle = '#3F435E';
  roundRect(ctx, 22, -4, 6, 8, 2);
  ctx.fill();

  ctx.restore();

  // Indicador de carga: arriba del auto, sobre el playón (el que carga es
  // el auto, y arriba del surtidor taparía el cartel del garaje)
  const ix = PIT.stopX, iy = PIT.y1 - 18;
  if (refueling) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ix, iy, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#3CB36A';
    ctx.beginPath();
    ctx.arc(ix, iy, 13, -Math.PI / 2, -Math.PI / 2 + (fuel / 100) * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#3F435E';
    ctx.font = '900 11px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⛽', ix, iy + 4);
    ctx.textAlign = 'left';
  } else if (t < fullMsgUntil) {
    ctx.fillStyle = '#3F435E';
    ctx.font = '900 13px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('¡Tanque lleno! ✓', ix, iy + 4);
    ctx.textAlign = 'left';
  }
}

// ---------- Auto ----------
// Con la velocidad máxima por encima de CFG.auto.formula1SiMaxSuperaKmh el
// auto rojo se convierte en un Fórmula 1 (colores del Alpine de Colapinto)
const carImage = new Image();
carImage.src = 'img/auto.svg';
const f1Image = new Image();
f1Image.src = 'img/f1.svg';
let CAR_W = 24, CAR_H = 48; // se pisan con CFG.auto al arrancar

function drawCar() {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.h + Math.PI / 2); // el SVG apunta hacia arriba

  // Sombra
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath();
  ctx.ellipse(2, 4, CAR_W / 2 + 4, CAR_H / 2 + 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Conos de luz: las bajas alumbran cerca, las altas lejos y más ancho
  if (lights >= 2) {
    const high = lights === 3;
    const reach = high ? 165 : 95, spread = high ? 34 : 26;
    ctx.fillStyle = high ? 'rgba(255, 250, 215, 0.42)' : 'rgba(255, 246, 180, 0.35)';
    ctx.beginPath();
    ctx.moveTo(-9, -22);
    ctx.lineTo(-spread, -reach);
    ctx.lineTo(spread, -reach);
    ctx.lineTo(9, -22);
    ctx.closePath();
    ctx.fill();
  }

  const img = settings.maxSpeed > CFG.auto.formula1SiMaxSuperaKmh ? f1Image : carImage;
  if (img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, -CAR_W / 2, -CAR_H / 2, CAR_W, CAR_H);
  } else {
    ctx.fillStyle = '#FF4136';
    ctx.fillRect(-CAR_W / 2, -CAR_H / 2, CAR_W, CAR_H);
  }

  // Faros: de posición apenas brillan; con bajas o altas, a pleno.
  // Atrás, las luces de posición quedan rojas tenues (el freno las aviva).
  if (lights >= 1) {
    ctx.fillStyle = lights === 1 ? 'rgba(255, 240, 170, 0.6)' : 'rgba(255, 240, 150, 0.95)';
    const fr = lights === 1 ? 2.2 : 3.4;
    ctx.beginPath();
    ctx.arc(-6.5, -21, fr, 0, Math.PI * 2);
    ctx.arc(6.5, -21, fr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(230, 30, 30, 0.7)';
    ctx.beginPath();
    ctx.arc(-6.5, 22, 2.2, 0, Math.PI * 2);
    ctx.arc(6.5, 22, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Guiños y balizas: lucecitas ámbar en las esquinas de la carrocería, al
  // lado de los faros y de las luces traseras. Chiquitas y casi sin halo:
  // a esta escala cualquier cosa más grande parece una mancha.
  if (blinkOn && (hazard || turnSignal)) {
    const sx = CAR_W / 2 - 4.2, sy = CAR_H / 2 - 4.6; // posición de la esquina
    ctx.fillStyle = '#FFB020';
    ctx.shadowColor = 'rgba(255, 176, 32, 0.8)';
    ctx.shadowBlur = 3;
    const sides = hazard ? [-1, 1] : [turnSignal === 'L' ? -1 : 1];
    for (const side of sides) {
      roundRect(ctx, side * sx - 1.6, -sy - 1, 3.2, 2, 0.8); ctx.fill(); // adelante
      roundRect(ctx, side * sx - 1.6, sy - 1, 3.2, 2, 0.8); ctx.fill();  // atrás
    }
    ctx.shadowBlur = 0;
  }

  // Luces de freno (también con el freno de mano)
  if ((keys.down || keys.hand) && displaySpeed > 0.3) {
    ctx.fillStyle = 'rgba(255, 60, 60, 0.95)';
    ctx.beginPath();
    ctx.arc(-6.5, 22, 3, 0, Math.PI * 2);
    ctx.arc(6.5, 22, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Globito de bocina
  if (keys.horn) {
    const bx = car.x + 30, by = car.y - 38;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    roundRect(ctx, bx - 8, by - 14, 64, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#F25C78';
    ctx.font = '900 13px Nunito, sans-serif';
    ctx.fillText('¡Bip bip!', bx, by + 4);
  }
}
