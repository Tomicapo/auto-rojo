'use strict';

// Dibujo por frame en el canvas visible: auto, surtidor, nubes.
// El fondo estático vive en track.js (canvas offscreen bg).

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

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

  // Indicador de carga: arito de progreso arriba del surtidor
  if (refueling) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y - 56, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#3CB36A';
    ctx.beginPath();
    ctx.arc(x, y - 56, 13, -Math.PI / 2, -Math.PI / 2 + (fuel / 100) * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#3F435E';
    ctx.font = '900 11px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⛽', x, y - 52);
    ctx.textAlign = 'left';
  } else if (t < fullMsgUntil) {
    ctx.fillStyle = '#3F435E';
    ctx.font = '900 13px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('¡Tanque lleno! ✓', x, y - 52);
    ctx.textAlign = 'left';
  }
}

// ---------- Auto ----------
const carImage = new Image();
carImage.src = 'img/auto.svg';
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

  // Conos de luz
  if (lightsOn) {
    ctx.fillStyle = 'rgba(255, 246, 180, 0.35)';
    ctx.beginPath();
    ctx.moveTo(-9, -22);
    ctx.lineTo(-26, -95);
    ctx.lineTo(26, -95);
    ctx.lineTo(9, -22);
    ctx.closePath();
    ctx.fill();
  }

  if (carImage.complete && carImage.naturalWidth > 0) {
    ctx.drawImage(carImage, -CAR_W / 2, -CAR_H / 2, CAR_W, CAR_H);
  } else {
    ctx.fillStyle = '#FF4136';
    ctx.fillRect(-CAR_W / 2, -CAR_H / 2, CAR_W, CAR_H);
  }

  // Faros encendidos
  if (lightsOn) {
    ctx.fillStyle = 'rgba(255, 240, 150, 0.95)';
    ctx.beginPath();
    ctx.arc(-6.5, -21, 3.4, 0, Math.PI * 2);
    ctx.arc(6.5, -21, 3.4, 0, Math.PI * 2);
    ctx.fill();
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
