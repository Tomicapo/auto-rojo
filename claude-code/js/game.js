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

  // Asistencia al manejo: dobla sola, frena antes de las curvas y hace la
  // parada en pits si se la mete en la entrada; sin modo derrape, pero el
  // freno de mano suelta la cola igual y la asistencia corrige
  const assist = settings.asistencia;
  const drift = settings.drift && !assist;
  const hand = keys.hand;
  const manual = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
  if (assist) updateAssistPit(manual); else assistPit = null;
  const maxPx = settings.maxSpeed / PX_TO_KMH;
  const road = onRoad(car.x, car.y);
  let effMax = road ? maxPx : maxPx * GR.factorVelocidadMax;  // el pasto frena
  if (assist) effMax = Math.min(effMax, assistSpeedLimit(F.frenado));
  // Limitador de pits: en la calle de pits nunca se pasa de la máxima
  const pitMax = CFG.pits.velocidadMaxKmh / PX_TO_KMH;
  const inPits = inPitZone(car.x, car.y);
  if (inPits) effMax = Math.min(effMax, pitMax);

  // Descomponemos la velocidad en componente "adelante" y "de costado"
  const cos = Math.cos(car.h), sin = Math.sin(car.h);
  let fSpd = car.vx * cos + car.vy * sin;
  let lat = -car.vx * sin + car.vy * cos;

  // Acelerador / freno / reversa (sin motor no hay propulsión)
  const accel = F.aceleracion * (road ? 1 : GR.factorAceleracion) * (sport ? CFG.caja.sportFactorAceleracion : 1);
  if (keys.up && engineOn) {
    if (brakingUp) {
      fSpd = Math.min(0, fSpd + F.frenado * dt);                              // frena desde marcha atrás
    } else {
      // Curva de motor: empuja fuerte abajo y pierde resto cerca de la máxima
      // (0→40 acelera mucho más rápido que 100→130)
      const spdRatio = effMax > 0 ? Math.max(0, Math.min(fSpd / effMax, 1)) : 1; // tope 0: retenido en el box
      fSpd += accel * Math.pow(1 - spdRatio, F.curvaAceleracion) * dt;
    }
  } else if (keys.down) {
    if (brakingDown) fSpd = Math.max(0, fSpd - F.frenado * dt);              // frena desde marcha adelante
    else if (engineOn) fSpd = Math.max(fSpd - F.aceleracionReversa * dt, -F.velocidadMaxReversaPxF);
    else fSpd -= Math.sign(fSpd) * Math.min(Math.abs(fSpd), F.frenado * dt); // freno sin motor
  } else {
    fSpd -= Math.sign(fSpd) * Math.min(Math.abs(fSpd), F.rozamientoRodadura * dt); // rodadura
  }
  // Freno de mano: traba las ruedas de atrás. Frena menos que el freno de
  // pedal, pero suelta el tren trasero (el agarre lateral se aplica más abajo)
  const FM = CFG.frenoMano;
  if (hand) fSpd -= Math.sign(fSpd) * Math.min(Math.abs(fSpd), FM.frenadoPxF * dt);
  // Por encima del máximo de la superficie (entrar al pasto, bajar la
  // velocidad máxima en settings) el auto decae gradualmente, no de golpe
  if (fSpd > effMax) fSpd = Math.max(effMax, fSpd - F.desaceleracionExcesoPxF * dt);
  if (inPits && fSpd > pitMax) fSpd = pitMax; // el limitador corta en seco, como el de verdad
  if (fSpd < -F.velocidadMaxReversaPxF) fSpd = -F.velocidadMaxReversaPxF;

  // Dirección: solo en movimiento, proporcional a la velocidad
  // Las flechas siempre mandan; la asistencia gira sola solo yendo hacia
  // adelante (marcha atrás no sabe seguir la pista)
  const steer = manual || (assist && fSpd > 0 ? assistSteer() : 0);
  if (steer && Math.abs(fSpd) > F.velocidadMinimaGiroPxF) {
    const spdFac = Math.min(Math.abs(fSpd) / F.velocidadRefGiroPxF, 1)
      * (1 - F.reduccionGiroAltaVelocidad * Math.min(Math.abs(fSpd) / maxPx, 1));
    // Con el freno de mano el volante pierde fuerza: no alcanza para frenar
    // el giro de la cola (ni el de la asistencia)
    car.h += steer * F.coefGiro * spdFac * Math.sign(fSpd) * dt * (hand ? FM.factorVolante : 1);
  }

  // Agarre lateral por eje: firme mata el deslizamiento, derrape lo deja
  // vivir. El freno de mano le saca agarre solo al eje de atrás: la trompa
  // sigue agarrada, la cola se abre y el auto gira sobre sí mismo (car.w);
  // sostenido y rápido, trompo. Con el mismo agarre en los dos ejes car.w no
  // nace y queda igual que un solo agarre lateral.
  const grip = (drift ? F.agarreLateralDerrape : F.agarreLateralFirme) * (road ? 1 : GR.factorAgarre);
  const half = CAR_H * 0.3; // del centro a cada eje (entre ejes ≈ 60 % del largo)
  // La goma tiene un tope (agarreMaxPxF2): con el auto cruzado no lo planta
  // en seco, sigue de largo derrapando. En el manejo normal no se llega.
  const tire = (v, g, cap) => v - Math.sign(v) * Math.min(Math.abs(v) * Math.min(g * dt, 1), cap * dt);
  const cap = F.agarreMaxPxF2 * (road ? 1 : GR.factorAgarre);
  const rearF = hand ? FM.factorAgarre : 1;
  const latF = tire(lat + car.w * half, grip, cap);
  const latR = tire(lat - car.w * half, grip * rearF, cap * rearF);
  lat = (latF + latR) / 2;
  // El auto tiene inercia: el giro que piden los ejes llega de a poco
  car.w += ((latF - latR) / (2 * half) - car.w) * F.respuestaGiro;
  // Freno de mano doblando: la cola sale hacia afuera de la curva con un
  // empujón que crece con la velocidad. Hacia dónde: la flecha, o con la
  // asistencia, la curva de la pista (siempre a la derecha, sentido horario)
  if (hand && fSpd > 0) {
    const turnDir = manual || (assist && raceNearest(car.x, car.y).corner ? 1 : 0);
    car.w += turnDir * FM.empujeCola * fSpd * dt;
  }
  if (Math.abs(lat) < 0.01) lat = 0;
  if (Math.abs(car.w) < 1e-4) car.w = 0;
  slipLat = latR; // lo leen las huellas, que son de las ruedas de atrás
  if (drift && Math.abs(lat) > CFG.derrape.umbralSlipPxF) {
    driftScore += Math.abs(lat) * dt * CFG.derrape.puntosPorSlip;
  }

  // Recomponemos y movemos. Va con el rumbo VIEJO (cos/sin), no con el que
  // acaba de girar: la velocidad conserva su dirección en el mundo, eso es la
  // inercia. El rumbo nuevo se nota en el próximo frame, cuando la
  // descomposición da un lateral distinto de cero — eso es el derrape.
  car.vx = cos * fSpd - sin * lat;
  car.vy = sin * fSpd + cos * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.h += car.w * dt; // como el volante, se nota en la descomposición del próximo frame
  // Limitador también al cruzar la línea en este frame: dentro de los pits
  // ningún frame pasa de la máxima
  if (inPitZone(car.x, car.y)) {
    const v = Math.hypot(car.vx, car.vy);
    if (v > pitMax) { car.vx *= pitMax / v; car.vy *= pitMax / v; fSpd = Math.min(fSpd, pitMax); }
  }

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

  // Nafta: solo consume con el motor encendido. En reserva avisa por voz;
  // en cero el motor se apaga y se terminó la partida.
  if (engineOn) {
    const spdFrac = Math.min(Math.abs(fSpd) / maxPx, 1);
    fuel = Math.max(0, fuel - (N.consumoRalentiPorFrame + (keys.up ? N.consumoAceleradorPorFrame * (0.4 + 0.6 * spdFrac) : 0)) * dt);
    if (fuel < N.reservaPorciento && !reserveWarned) {
      reserveWarned = true;
      speak('¡Queda poca nafta! Andá a cargar');
    }
    if (fuel <= 0) endGame();
  }

  // Carga en el surtidor: detenido al lado y con el motor apagado (lo tiene
  // que apagar el jugador). Cuando el tanque se llena queda "trabado" hasta
  // alejarse, así no vuelve a arrancar la carga (ni el ruido). Sin nafta la
  // partida ya terminó: no carga aunque haya muerto al lado del surtidor.
  const nearPump = Math.hypot(car.x - PIT.stopX, car.y - PIT.stopY) < N.radioCargaPx;
  if (!nearPump) fullLatch = false;
  refueling = nearPump && !fullLatch && !engineOn && !gameOver
    && Math.abs(fSpd) < CFG.pits.umbralDetencionPxF && fuel < 100;
  if (refueling) {
    fuel = Math.min(100, fuel + N.cargaPorFrame * dt);
    if (t - lastGlug > N.segundosEntreGlugs) { blip(620 + fuel * 3, 0.08, 0.04); lastGlug = t; }
    if (fuel >= 100) {
      dingFull();
      speak('¡Tanque lleno!');
      fullMsgUntil = t + N.segundosCartelLleno;
      fullLatch = true;
      refueling = false;
    }
  }

  // Contramano: la trompa apunta en contra del sentido de carrera (más de
  // 120°) y el auto se mueve. Por la trompa y no por el movimiento, así
  // retroceder un poco para destrabarse no lo dispara. Con histéresis: tarda
  // un ratito en aparecer y en irse, para que no parpadee en cada volantazo.
  const CM = CFG.contramano;
  const tg = centerlineNearest(car.x, car.y);
  const against = road && Math.abs(fSpd) * PX_TO_KMH > CM.velocidadMinKmh
    && Math.cos(car.h) * tg.tx + Math.sin(car.h) * tg.ty < -0.5;
  wrongWayT = Math.min(CM.segundosParaAvisar, Math.max(0, wrongWayT + (against ? dtSec : -dtSec)));
  if (wrongWayT >= CM.segundosParaAvisar) wrongWay = true;
  else if (wrongWayT === 0) wrongWay = false;

  // Caja automática: P R N D
  const CJ = CFG.caja;
  if (!engineOn) {
    gear = Math.abs(fSpd) < CJ.umbralMovimientoPxF ? 'P' : 'N';
  } else if (Math.abs(fSpd) < CJ.umbralMovimientoPxF && !keys.up && !keys.down) {
    stillTime += dtSec;
    // Con el freno de mano puesto queda en P al toque: para eso sirve
    gear = (hand || stillTime > CJ.segundosHastaP) ? 'P' : 'N';
  } else {
    stillTime = 0;
    gear = fSpd < -CJ.umbralReversaPxF ? 'R' : (sport ? 'S' : 'D');
  }
  gearNum = (gear === 'D' || gear === 'S') ? autoGear(Math.abs(fSpd), maxPx).ix + 1 : 0;

  // Tacómetro: vueltas simuladas a partir de la misma caja de 4 marchas.
  // Dentro de cada marcha sube con la velocidad y al cambiar cae de golpe.
  const TB = CFG.tablero;
  let rpmTarget = 0;
  if (engineOn) {
    const s = Math.abs(fSpd);
    if (s < CJ.umbralMovimientoPxF) {
      rpmTarget = TB.rpmRalenti + (keys.up ? 700 : 0); // acelerando parado sube un poco
    } else {
      const g = autoGear(s, maxPx);
      const lo = sport ? TB.rpmSportMin : TB.rpmCambioMin, hi = sport ? TB.rpmSportMax : TB.rpmCambioMax;
      rpmTarget = lo + Math.min(1, g.frac) * (hi - lo); // en S estira hasta casi la zona roja
    }
  }
  rpm += (rpmTarget - rpm) * Math.min(1, TB.suavizadoAguja * dt);

  // Temperatura del motor: sube hasta la mitad del reloj con el motor
  // prendido, y se enfría despacio cuando se apaga. Manejar por el pasto la
  // sube hacia la zona roja; al llegar, el motor se apaga (overheat()) y la
  // aguja vuelve a la mitad en enfriadoRecalentadoSeg. Lo que pasó la mitad
  // baja solo, con el motor prendido o no.
  const hotSpan = TB.tempRojaDesde - 0.5;
  if (overheatT > 0) {
    overheatT = Math.max(0, overheatT - dtSec);
    engineTemp = 0.5 + (overheatFrom - 0.5) * overheatT / TB.enfriadoRecalentadoSeg;
    if (overheatT === 0) speak('¡Listo! El motor ya se enfrió, podés prenderlo');
  } else if (engineOn && !road && Math.abs(fSpd) > CJ.umbralMovimientoPxF) {
    engineTemp += hotSpan * dtSec / TB.tempPastoSeg;
    if (engineTemp >= TB.tempRojaDesde) overheat();
  } else if (engineTemp > 0.5) {
    engineTemp = Math.max(0.5, engineTemp - hotSpan * dtSec / TB.tempBajaPistaSeg);
  } else {
    const tempTarget = engineOn ? 0.5 : 0;
    const tempStep = 0.5 * dtSec / (engineOn ? TB.tempCalienteSeg : TB.tempEnfriaSeg);
    engineTemp += Math.sign(tempTarget - engineTemp) * Math.min(Math.abs(tempTarget - engineTemp), tempStep);
  }

  // Guiño: se apaga solo al enderezar después de doblar hacia ese lado
  if (turnSignal) {
    const steerDir = keys.left ? 'L' : keys.right ? 'R' : null;
    if (steerDir === turnSignal && Math.abs(fSpd) > F.velocidadMinimaGiroPxF) turnSteered = true;
    else if (!steerDir && turnSteered) { turnSignal = null; turnSteered = false; }
  }
  // Relé de guiños y balizas: una sola fase compartida, clic-clac en cada cambio
  const phase = Math.floor((t * 1000) / TB.guinoMs) % 2;
  blinkOn = phase === 0;
  if ((turnSignal || hazard) && phase !== turnPhase) { turnPhase = phase; relayClick(phase); }

  displaySpeed = fSpd;
  updateEngineSound(fSpd, maxPx);
}

// Asistencia en pits: si con la asistencia puesta se toca ➡️ en la entrada
// (o el auto ya está adentro), sigue el carril, frena en el box
// del surtidor y lo retiene ahí hasta que se suelta y se vuelve a apretar el
// acelerador: así un chico que no lo suelta nunca no sale antes de cargar.
// Después lleva el auto de vuelta a la pista.
function updateAssistPit(manual) {
  const fwd = car.vx * Math.cos(car.h) + car.vy * Math.sin(car.h);
  const pn = pitNearest(car.x, car.y);
  const total = PIT.pathS[PIT.pathS.length - 1];
  if (!assistPit) {
    if (fwd <= 0) return;
    const inside = inPitZone(car.x, car.y);
    if (inside) { assistPit = pn.s >= PIT.sStop ? 'out' : 'in'; return; }
    // Un toque de ➡️ (hacia adentro) en la zona de entrada pide la parada:
    // la asistencia cruza la pista desde la línea de carrera y se mete sola
    const atEntry = pn.s < PIT.sZoneIn && car.x > PIT.x2 && car.x < PIT.path[0][0] + 80 && car.y > PIT.trackIn - 10;
    if (atEntry && manual > 0) assistPit = 'in';
    return;
  }
  // Se arrepintió (⬅️ antes de la línea del limitador), lo sacaron lejos a la
  // fuerza, o ya volvió a la pista
  if ((assistPit === 'in' && pn.s < PIT.sZoneIn && manual < 0)
    || pn.d > TRACK_W || pn.s >= total - PIT.taper * 0.5) { assistPit = null; return; }
  if (assistPit === 'in') {
    if (pn.s > PIT.sStop + 30) assistPit = 'out'; // se pasó del box
    else if (pn.s >= PIT.sStop - 6 && Math.abs(fwd) < 0.1) { assistPit = 'stop'; pitUpReleased = !keys.up; }
  } else if (assistPit === 'stop') {
    if (!keys.up) pitUpReleased = true;
    else if (pitUpReleased) assistPit = 'out';
  }
}

// Volante automático: apunta a un punto un poco más adelante (de la línea
// de carrera, o del carril de pits si está haciendo la parada) y
// gira proporcional al ángulo que le falta (-1..1, como las flechas)
function assistSteer() {
  const A = CFG.asistencia;
  let tx, ty;
  if (assistPit) {
    [tx, ty] = pitPointAt(pitNearest(car.x, car.y).s + A.anticipacionPx * 0.6);
  } else {
    let p = raceNearest(car.x, car.y);
    const steps = 6, step = A.anticipacionPx / steps; // a pasos, para seguir las curvas
    for (let i = 0; i < steps; i++) p = raceNearest(p.x + p.tx * step, p.y + p.ty * step);
    tx = p.x; ty = p.y;
  }
  let err = Math.atan2(ty - car.y, tx - car.x) - car.h;
  err = Math.atan2(Math.sin(err), Math.cos(err));
  return Math.max(-1, Math.min(1, err * A.ganancia));
}

// Velocidad que deja llevar la asistencia: libre en las rectas y, antes de
// cada curva, la que permite llegar frenando a la de la curva (v² = agarre·R).
// Mira hacia adelante lo que tarda en frenar desde la velocidad actual.
// Frena con el decaimiento por exceso (más fuerte que `decel`): llega con margen.
function assistSpeedLimit(decel) {
  const A = CFG.asistencia;
  const vCurve = Math.sqrt(A.agarreCurvaPxF2 * RACE_R);
  const v = Math.max(0, car.vx * Math.cos(car.h) + car.vy * Math.sin(car.h));
  const look = Math.max(0, v * v - vCurve * vCurve) / (2 * decel) + 40;
  const step = 20;
  let lim = Infinity;
  let p = raceNearest(car.x, car.y);
  for (let d = 0; d <= look; d += step) {
    if (p.corner) { lim = Math.sqrt(vCurve * vCurve + 2 * decel * d); break; }
    p = raceNearest(p.x + p.tx * step, p.y + p.ty * step);
  }
  // Parada en pits: llega a la línea del limitador ya en la máxima de pits
  // y frena hasta quedar quieto en el box
  if (assistPit) {
    const s = pitNearest(car.x, car.y).s;
    const vPit = CFG.pits.velocidadMaxKmh / PX_TO_KMH;
    let pl = s > PIT.sZoneOut ? Infinity
      : s < PIT.sZoneIn ? Math.sqrt(vPit * vPit + 2 * decel * (PIT.sZoneIn - s)) : vPit;
    if (assistPit === 'stop') pl = 0;
    else if (assistPit === 'in') {
      const left = PIT.sStop - s;
      pl = Math.min(pl, left > 4 ? Math.max(0.25, Math.sqrt(2 * decel * (left - 4))) : 0);
    }
    lim = Math.min(lim, pl);
  }
  return lim;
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

// ---------- Motor y guiños (los llaman la llave del tablero y el teclado) ----------
function toggleEngine() {
  // Sin nafta o recalentado, el burro gira pero no arranca
  if (!engineOn && (fuel <= 0 || overheatT > 0)) { crankSound(); return; }
  engineOn = !engineOn;
  ignitionBtn.classList.toggle('on', engineOn);
  if (engineOn) {
    ignitionSound();
    sweepStart = t; // al dar contacto las agujas hacen el barrido, como el Focus
  } else {
    clickSound();
  }
}

// Se acabó la nafta: el motor muere y no vuelve a arrancar. La partida
// nueva (medio tanque, parcial en cero) queda guardada para el próximo F5;
// el total de kilómetros se conserva, es el odómetro del auto.
function endGame() {
  if (gameOver) return;
  gameOver = true;
  engineOn = false;
  ignitionBtn.classList.remove('on');
  engineDieSound();
  speak('¡Se acabó la nafta!');
  store.set('ar-progress', { total: odoTotal, trip: 0, fuel: CFG.nafta.tanqueAlReiniciar });
  document.getElementById('game-over').hidden = false;
}

// El motor llegó a la zona roja: se apaga y no arranca hasta que se enfría.
// Lo vuelve a prender el jugador; la voz le avisa cuándo.
function overheat() {
  engineOn = false;
  ignitionBtn.classList.remove('on');
  overheatT = CFG.tablero.enfriadoRecalentadoSeg;
  overheatFrom = engineTemp;
  engineDieSound();
  speak('¡Se recalentó el motor! Esperá que se enfríe');
}

function toggleSport() {
  sport = !sport;
  clickSound();
}

// Tecla A: mismo efecto que el switch de configuración, que queda sincronizado
function toggleAssist() {
  settings.asistencia = !settings.asistencia;
  assistToggle.checked = settings.asistencia;
  store.set('ar-settings', settings);
  clickSound();
}

function toggleHazard() {
  hazard = !hazard;
  hazardBtn.classList.toggle('on', hazard);
  turnPhase = -1;
  clickSound();
}

function setTurnSignal(dir) {
  turnSignal = turnSignal === dir ? null : dir; // la misma tecla lo apaga
  turnSteered = false;
  turnPhase = -1;
}

// ---------- Arranque ----------
function start() {
  // Sin settings guardados, el valor inicial sale del config.js
  if (!hasStoredSettings) {
    settings.maxSpeed = CFG.juego.velocidadMaxPorDefectoKmh;
    maxSpeedInput.value = settings.maxSpeed;
    maxSpeedOut.textContent = `${settings.maxSpeed} km/h`;
  }
  buildSpeedo(); // la escala del velocímetro depende de la velocidad máxima
  CAR_W = CFG.auto.anchoPx;
  CAR_H = CFG.auto.largoPx;

  // Estado inicial desde el config
  engineOn = false; // siempre arranca apagado: lo prende el jugador
  lights = CFG.inicio.lucesEncendidas ? 2 : 0; // prendidas = bajas
  ignitionBtn.classList.toggle('on', engineOn);
  if (!hasStoredProgress) fuel = CFG.inicio.naftaInicial;
  if (fuel <= 0) fuel = CFG.nafta.tanqueAlReiniciar; // guardado viejo en cero: que se pueda jugar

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
  drawSunWink();
  updateSkidMarks();
  ctx.drawImage(marks, 0, 0);
  drawPump();
  drawCar();
  updateSparks(dt);
  drawClouds(dt);
  updateHUD();

  requestAnimationFrame(loop);
}

start();
