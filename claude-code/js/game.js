'use strict';

/* =========================================================
   Auto Rojo — manejo libre para chicos
   Física vectorial (nivel 3/5) · nafta + pits F1 · WebAudio
   Pantalla completa: la pista se adapta al tamaño de la ventana

   Este archivo: física, vueltas, arranque y loop principal.
   El resto vive en utils / config-loader / state / audio /
   track / render / hud / input (scripts clásicos, scope global
   compartido — el orden de carga está en index.html).
   ========================================================= */

// ---------- Física (nivel 3/5: realista moderado) ----------
function update(dt) {
  const dtSec = dt / 60;
  t += dtSec;

  const F = CFG.fisica, GR = CFG.pasto, N = CFG.nafta;

  const maxPx = settings.maxSpeed / PX_TO_KMH;
  const road = onRoad(car.x, car.y);
  const surfMax = road ? maxPx : maxPx * GR.factorVelocidadMax;  // el pasto frena
  const effMax = fuel <= 0 ? Math.min(N.velocidadMaxSinNaftaPxF, surfMax) : surfMax; // sin nafta: a gatas

  // Descomponemos la velocidad en componente "adelante" y "de costado"
  const cos = Math.cos(car.h), sin = Math.sin(car.h);
  let fSpd = car.vx * cos + car.vy * sin;
  let lat = -car.vx * sin + car.vy * cos;

  // Acelerador / freno / reversa (sin motor no hay propulsión)
  const accel = F.aceleracion * (fuel <= 0 ? N.factorAceleracionSinNafta : 1) * (road ? 1 : GR.factorAceleracion);
  if (keys.up && engineOn) {
    if (brakingUp) {
      fSpd = Math.min(0, fSpd + F.frenado * dt);                              // frena desde marcha atrás
    } else {
      // Curva de motor: empuja fuerte abajo y pierde resto cerca de la máxima
      // (0→40 acelera mucho más rápido que 100→130)
      const spdRatio = Math.max(0, Math.min(fSpd / effMax, 1));
      fSpd += accel * Math.pow(1 - spdRatio, F.curvaAceleracion) * dt;
    }
  } else if (keys.down) {
    if (brakingDown) fSpd = Math.max(0, fSpd - F.frenado * dt);              // frena desde marcha adelante
    else if (engineOn) fSpd = Math.max(fSpd - F.aceleracionReversa * dt, -F.velocidadMaxReversaPxF);
    else fSpd -= Math.sign(fSpd) * Math.min(Math.abs(fSpd), F.frenado * dt); // freno sin motor
  } else {
    fSpd -= Math.sign(fSpd) * Math.min(Math.abs(fSpd), F.rozamientoRodadura * dt); // rodadura
  }
  // Por encima del máximo de la superficie (entrar al pasto, bajar la
  // velocidad máxima en settings) el auto decae gradualmente, no de golpe
  if (fSpd > effMax) fSpd = Math.max(effMax, fSpd - F.desaceleracionExcesoPxF * dt);
  if (fSpd < -F.velocidadMaxReversaPxF) fSpd = -F.velocidadMaxReversaPxF;

  // Dirección: solo en movimiento, proporcional a la velocidad
  const steer = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
  if (steer && Math.abs(fSpd) > F.velocidadMinimaGiroPxF) {
    const spdFac = Math.min(Math.abs(fSpd) / F.velocidadRefGiroPxF, 1)
      * (1 - F.reduccionGiroAltaVelocidad * Math.min(Math.abs(fSpd) / maxPx, 1));
    car.h += steer * F.coefGiro * spdFac * Math.sign(fSpd) * dt;
  }

  // Agarre lateral: firme mata el deslizamiento, derrape lo deja vivir
  const grip = (settings.drift ? F.agarreLateralDerrape : F.agarreLateralFirme) * (road ? 1 : GR.factorAgarre);
  lat *= Math.max(0, 1 - grip * dt);
  if (Math.abs(lat) < 0.01) lat = 0;
  if (settings.drift && Math.abs(lat) > CFG.derrape.umbralSlipPxF) {
    driftScore += Math.abs(lat) * dt * CFG.derrape.puntosPorSlip;
  }

  // Recomponemos y movemos
  const c2 = Math.cos(car.h), s2 = Math.sin(car.h);
  car.vx = c2 * fSpd - s2 * lat;
  car.vy = s2 * fSpd + c2 * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Bordes del mundo: rebote suave
  const m = CFG.juego.margenBordePx;
  const bounce = -CFG.juego.reboteBorde;
  if (car.x < m) { car.x = m; car.vx *= bounce; }
  if (car.x > W - m) { car.x = W - m; car.vx *= bounce; }
  if (car.y < m) { car.y = m; car.vy *= bounce; }
  if (car.y > H - m) { car.y = H - m; car.vy *= bounce; }

  // Cuentakilómetros (total + parcial)
  const distM = Math.hypot(car.vx, car.vy) * dt * M_PER_PX;
  odoTotal += distM;
  odoTrip += distM;

  // Nafta: solo consume con el motor encendido
  if (engineOn) {
    const spdFrac = Math.min(Math.abs(fSpd) / maxPx, 1);
    fuel = Math.max(0, fuel - (N.consumoRalentiPorFrame + (keys.up ? N.consumoAceleradorPorFrame * (0.4 + 0.6 * spdFrac) : 0)) * dt);
  }

  // Carga en el surtidor: detenido al lado. Cuando el tanque se llena queda
  // "trabado" hasta alejarse, así no vuelve a arrancar la carga (ni el ruido).
  const nearPump = Math.hypot(car.x - PIT.stopX, car.y - PIT.stopY) < N.radioCargaPx;
  if (!nearPump) fullLatch = false;
  refueling = nearPump && !fullLatch && Math.abs(fSpd) < CFG.pits.umbralDetencionPxF && fuel < 100;
  if (refueling) {
    fuel = Math.min(100, fuel + N.cargaPorFrame * dt);
    if (t - lastGlug > N.segundosEntreGlugs) { blip(620 + fuel * 3, 0.08, 0.04); lastGlug = t; }
    if (fuel >= 100) {
      dingFull();
      fullMsgUntil = t + N.segundosCartelLleno;
      fullLatch = true;
      refueling = false;
    }
  }

  // Caja automática: P R N D
  const CJ = CFG.caja;
  if (!engineOn) {
    gear = Math.abs(fSpd) < CJ.umbralMovimientoPxF ? 'P' : 'N';
  } else if (Math.abs(fSpd) < CJ.umbralMovimientoPxF && !keys.up && !keys.down) {
    stillTime += dtSec;
    gear = stillTime > CJ.segundosHastaP ? 'P' : 'N';
  } else {
    stillTime = 0;
    gear = fSpd < -CJ.umbralReversaPxF ? 'R' : 'D';
  }

  displaySpeed = fSpd;
  updateEngineSound(fSpd, maxPx);
}

// ---------- Detección de vueltas ----------
function checkLap() {
  const inBottomStraight = car.y > CY + INNER_RY && car.y < CY + OUTER_RY;
  const side = car.x >= CX ? 'R' : 'L';

  // Habilitar conteo solo después de que el auto haya pasado por la mitad superior de la pista
  if (!lapReady && car.y < CY) lapReady = true;

  if (lapSide !== side) {
    if (lapReady && inBottomStraight && lapSide === 'R' && side === 'L') {
      lapCount++;
      el.lapNum.textContent = lapCount;
      el.lapWidget.classList.add('lap--flash');
      setTimeout(() => el.lapWidget.classList.remove('lap--flash'), 600);
    }
    lapSide = side;
  }
}

// ---------- Arranque ----------
function start() {
  // Sin settings guardados, el valor inicial sale del config.js
  if (!hasStoredSettings) {
    settings.maxSpeed = CFG.juego.velocidadMaxPorDefectoKmh;
    maxSpeedInput.value = settings.maxSpeed;
    maxSpeedOut.textContent = `${settings.maxSpeed} km/h`;
  }
  CAR_W = CFG.auto.anchoPx;
  CAR_H = CFG.auto.largoPx;

  // Estado inicial desde el config
  engineOn = CFG.inicio.motorEncendido;
  lightsOn = CFG.inicio.lucesEncendidas;
  ignitionBtn.classList.toggle('on', engineOn);
  if (!hasStoredProgress) fuel = CFG.inicio.naftaInicial;

  setInterval(saveProgress, CFG.juego.guardarProgresoMs);

  layout();
  car.x = CX;
  car.y = CY + OUTER_RY - TRACK_W / 2;
  window.addEventListener('resize', layout);
  requestAnimationFrame(loop);
}

let lastTime = null;

function loop(time) {
  if (lastTime === null) lastTime = time;
  const dt = Math.min((time - lastTime) / (1000 / 60), 3); // normalizado a 60 FPS
  lastTime = time;

  update(dt);
  checkLap();

  ctx.drawImage(bg, 0, 0);
  drawPump();
  drawCar();
  drawClouds(dt);
  updateHUD();

  requestAnimationFrame(loop);
}

start();
