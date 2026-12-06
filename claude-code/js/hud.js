'use strict';

// Tablero (cluster estilo Ford Focus III) y diálogo de configuración: todo
// lo que es DOM. Los relojes son SVG armados acá en runtime: escala, zona
// roja y aguja. La aguja se mueve rotando su <g> cada frame, con suavizado.

const settingsDialog = document.getElementById('settings');

const el = {
  lapWidget: document.getElementById('lap-widget'),
  lapNum: document.getElementById('lap-num'),
  wrongWay: document.getElementById('wrong-way'),
  speed: document.getElementById('speed'),
  odoTotal: document.getElementById('odo-total'),
  odoTrip: document.getElementById('odo-trip'),
  gears: [...document.querySelectorAll('#gear-box span')],
  gearNum: document.getElementById('gear-num'),
  driftChip: document.getElementById('drift-chip'),
  driftScore: document.getElementById('drift-score'),
  lampFuel: document.getElementById('lamp-fuel'),
  lampHand: document.getElementById('lamp-hand'),
  lampPos: document.getElementById('lamp-pos'),
  lampLow: document.getElementById('lamp-low'),
  lampHigh: document.getElementById('lamp-high'),
  lampCheck: document.getElementById('lamp-check'),
  lampAssist: document.getElementById('lamp-assist'),
  lampBatt: document.getElementById('lamp-batt'),
  lampTurnL: document.getElementById('lamp-turn-l'),
  lampTurnR: document.getElementById('lamp-turn-r'),
};

// ---------- Relojes SVG ----------
const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const k of Object.keys(attrs)) n.setAttribute(k, attrs[k]);
  if (text !== undefined) n.textContent = text;
  return n;
}

// Punto sobre el reloj: ángulo en grados desde las 12, en sentido horario
function polar(cx, cy, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function arcPath(cx, cy, r, a0, a1) {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

// Arma un reloj adentro de un <svg> y devuelve cómo mover su aguja.
//   max/step/minor: escala y separación de marcas grandes y chicas
//   aMin/aMax: ángulos del recorrido (desde las 12, horario)
//   labels: función valor → texto (o null para no rotular)
//   redFrom: valor desde el que va la zona roja
//   caption: texto chico bajo el eje ("km/h", "x1000 r/min")
//   icon: emoji impreso en la cara (relojes chicos)
function buildDial(svg, o) {
  svg.textContent = '';
  const { cx, cy, r, max, step, minor, aMin, aMax } = o;
  const ang = (v) => aMin + ((aMax - aMin) * Math.min(Math.max(v, 0), max)) / max;

  // Cara negra con aro "ice blue"
  svg.appendChild(svgEl('circle', { cx, cy, r: r + 9, fill: '#0A0C11' }));
  svg.appendChild(svgEl('path', {
    d: arcPath(cx, cy, r + 5, aMin - 6, aMax + 6), fill: 'none',
    stroke: 'rgba(127, 196, 255, 0.55)', 'stroke-width': 1.5,
  }));
  svg.appendChild(svgEl('path', {
    d: arcPath(cx, cy, r + 5, aMin - 6, aMax + 6), fill: 'none',
    stroke: 'rgba(127, 196, 255, 0.18)', 'stroke-width': 6,
  }));

  // Zona roja
  if (o.redFrom !== undefined && o.redFrom < max) {
    svg.appendChild(svgEl('path', {
      d: arcPath(cx, cy, r - 2, ang(o.redFrom), aMax), fill: 'none',
      stroke: '#E8202A', 'stroke-width': 5, 'stroke-linecap': 'butt',
    }));
  }

  // Marcas y números
  for (let v = 0; v <= max + 1e-9; v += minor) {
    const isMajor = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    const a = ang(v);
    const [x0, y0] = polar(cx, cy, r, a);
    const [x1, y1] = polar(cx, cy, r - (isMajor ? 10 : 5), a);
    svg.appendChild(svgEl('line', {
      x1: x0, y1: y0, x2: x1, y2: y1,
      stroke: isMajor ? '#FFFFFF' : '#8E97A8', 'stroke-width': isMajor ? 2.4 : 1.4,
      'stroke-linecap': 'round',
    }));
    if (isMajor && o.labels) {
      const txt = o.labels(v);
      if (txt !== null) {
        const [lx, ly] = polar(cx, cy, r - o.labelInset, a);
        svg.appendChild(svgEl('text', {
          x: lx, y: ly, fill: '#FFFFFF', 'font-size': o.fontSize, 'font-weight': 700,
          'text-anchor': 'middle', 'dominant-baseline': 'central',
          'font-family': "'Barlow Condensed', 'Nunito', sans-serif",
        }, txt));
      }
    }
  }

  if (o.icon) {
    svg.appendChild(svgEl('text', {
      x: cx, y: cy - r * 0.42, 'font-size': 13, 'text-anchor': 'middle',
      'dominant-baseline': 'central',
    }, o.icon));
  }
  if (o.caption) {
    svg.appendChild(svgEl('text', {
      x: cx, y: cy + r * 0.5, fill: '#9FB3CC', 'font-size': 10, 'font-weight': 600,
      'text-anchor': 'middle', 'dominant-baseline': 'central',
      'font-family': "'Barlow Condensed', 'Nunito', sans-serif",
    }, o.caption));
  }

  // Aguja roja + eje cromado (el eje no gira)
  const needle = svgEl('g', {});
  const tail = o.tail ?? 12;
  needle.appendChild(svgEl('polygon', {
    points: `${cx - 2.6},${cy + tail} ${cx},${cy - (r - 4)} ${cx + 2.6},${cy + tail}`,
    fill: '#E8202A',
  }));
  svg.appendChild(needle);
  svg.appendChild(svgEl('circle', { cx, cy, r: o.hub ?? 7, fill: '#2A2E36', stroke: '#8D939E', 'stroke-width': 2 }));

  let shown = aMin; // ángulo suavizado
  return {
    max,
    // value: valor a mostrar; instant: sin suavizado (barrido)
    set(value, instant) {
      const target = ang(value);
      shown = instant ? target : shown + (target - shown) * Math.min(1, CFG.tablero.suavizadoAguja * 1.4);
      needle.setAttribute('transform', `rotate(${shown} ${cx} ${cy})`);
    },
  };
}

const dials = {};

dials.tacho = buildDial(document.getElementById('tacho'), {
  cx: 80, cy: 80, r: 66, max: 8, step: 1, minor: 0.5, aMin: -120, aMax: 120,
  labels: (v) => String(v), labelInset: 23, fontSize: 15,
  redFrom: 6.5, caption: 'x1000 r/min',
});

// El velocímetro depende de la velocidad máxima configurada: se re-arma
// cuando cambia el slider. Las marcas se espacian con el tope (de 10, 20 o 40
// km/h) para que los números no se encimen, y el tope se redondea a esa marca.
function buildSpeedo() {
  const step = settings.maxSpeed <= 100 ? 10 : settings.maxSpeed <= 200 ? 20 : 40;
  const max = Math.max(60, Math.ceil(settings.maxSpeed / step) * step);
  dials.speedo = buildDial(document.getElementById('speedo'), {
    cx: 80, cy: 80, r: 66, max, step, minor: step / 2, aMin: -120, aMax: 120,
    labels: (v) => String(v), labelInset: 23, fontSize: max >= 240 ? 11 : max >= 160 ? 12 : 14,
    caption: 'km/h',
  });
}

dials.fuel = buildDial(document.getElementById('fuel-gauge'), {
  cx: 48, cy: 62, r: 44, max: 1, step: 0.5, minor: 0.25, aMin: -55, aMax: 55,
  labels: (v) => (v === 0 ? 'E' : v === 1 ? 'F' : null), labelInset: 17, fontSize: 12,
  redFrom: undefined, icon: '⛽', tail: 6, hub: 5,
});
dials.temp = buildDial(document.getElementById('temp-gauge'), {
  cx: 48, cy: 62, r: 44, max: 1, step: 0.5, minor: 0.25, aMin: -55, aMax: 55,
  labels: (v) => (v === 0 ? 'C' : v === 1 ? 'H' : null), labelInset: 17, fontSize: 12,
  redFrom: CFG.tablero.tempRojaDesde, icon: '🌡️', tail: 6, hub: 5,
});

// ---------- Actualización por frame ----------
function updateHUD() {
  const TB = CFG.tablero;
  const kmh = Math.abs(displaySpeed) * PX_TO_KMH;

  // Barrido de agujas al dar contacto: todas al tope y de vuelta, con
  // todos los testigos prendidos, como el chequeo del Focus
  const sw = t - sweepStart;
  const sweeping = sw >= 0 && sw < TB.barridoSeg;
  if (sweeping) {
    const k = Math.sin((Math.PI * sw) / TB.barridoSeg);
    dials.tacho.set(k * dials.tacho.max, true);
    dials.speedo.set(k * dials.speedo.max, true);
    dials.fuel.set(k, true);
    dials.temp.set(k, true);
  } else {
    dials.tacho.set(rpm / 1000);
    dials.speedo.set(kmh);
    dials.fuel.set(fuel / 100);
    dials.temp.set(engineTemp);
  }

  el.speed.textContent = Math.round(kmh);
  el.odoTotal.textContent = (odoTotal / 1000).toFixed(1);
  el.odoTrip.textContent = (odoTrip / 1000).toFixed(2);
  el.gears.forEach((s) => s.classList.toggle('active', s.dataset.g === gear));
  el.gearNum.textContent = gearNum || '–';
  el.gearNum.classList.toggle('on', gearNum > 0);
  el.driftChip.hidden = !settings.drift; // en modo firme no se muestra el puntaje
  el.driftScore.textContent = Math.floor(driftScore);

  // Testigos
  el.lampFuel.classList.toggle('on', sweeping || fuel < CFG.nafta.reservaPorciento);
  el.lampHand.classList.toggle('on', sweeping || keys.hand);
  el.lampPos.classList.toggle('on', sweeping || lights >= 1); // como el Focus: posición sigue prendida con bajas y altas
  el.lampLow.classList.toggle('on', sweeping || lights === 2);
  el.lampHigh.classList.toggle('on', sweeping || lights === 3);
  el.lampCheck.classList.toggle('on', sweeping || !engineOn); // contacto sin motor
  el.lampBatt.classList.toggle('on', sweeping || !engineOn);
  el.lampAssist.classList.toggle('on', sweeping || !!settings.asistencia);
  el.lampTurnL.classList.toggle('on', sweeping || ((hazard || turnSignal === 'L') && blinkOn));
  el.lampTurnR.classList.toggle('on', sweeping || ((hazard || turnSignal === 'R') && blinkOn));
  hazardBtn.classList.toggle('blink', hazard && blinkOn); // el botón late con las balizas

  el.wrongWay.hidden = !wrongWay;
}

document.getElementById('trip-reset').addEventListener('click', (e) => {
  odoTrip = 0;
  saveProgress();
  e.currentTarget.blur();
});

// Llave de encendido (el estado inicial se aplica en start() desde CFG.inicio)
const ignitionBtn = document.getElementById('ignition');
ignitionBtn.addEventListener('click', () => {
  initAudio();
  toggleEngine();
  ignitionBtn.blur();
});

// Balizas: triángulo rojo debajo del ENGINE START
const hazardBtn = document.getElementById('hazard-btn');
hazardBtn.addEventListener('click', () => {
  initAudio();
  toggleHazard();
  hazardBtn.blur();
});

// ---------- Settings ----------
const maxSpeedInput = document.getElementById('max-speed');
const maxSpeedOut = document.getElementById('max-speed-out');
const driftToggle = document.getElementById('drift-toggle');

maxSpeedInput.value = settings.maxSpeed;
maxSpeedOut.textContent = `${settings.maxSpeed} km/h`;
driftToggle.checked = settings.drift;

maxSpeedInput.addEventListener('input', () => {
  settings.maxSpeed = Number(maxSpeedInput.value);
  maxSpeedOut.textContent = `${settings.maxSpeed} km/h`;
  store.set('ar-settings', settings);
  buildSpeedo(); // la escala del velocímetro sigue al máximo
});

driftToggle.addEventListener('change', () => {
  settings.drift = driftToggle.checked;
  store.set('ar-settings', settings);
});

// Asistencia: la física la lee de settings en cada frame
const assistToggle = document.getElementById('assist-toggle');
assistToggle.checked = !!settings.asistencia;

assistToggle.addEventListener('change', () => {
  settings.asistencia = assistToggle.checked;
  store.set('ar-settings', settings);
});

const voiceToggle = document.getElementById('voice-toggle');
voiceToggle.checked = settings.voz;

voiceToggle.addEventListener('change', () => {
  settings.voz = voiceToggle.checked;
  store.set('ar-settings', settings);
  if (settings.voz) speak('¡Hola! Vamos a manejar'); // muestra de cómo suena
});

// Volúmenes: motor y efectos por separado
const volMotorInput = document.getElementById('vol-motor');
const volMotorOut = document.getElementById('vol-motor-out');
const volFxInput = document.getElementById('vol-fx');
const volFxOut = document.getElementById('vol-fx-out');

volMotorInput.value = settings.volMotor ?? 30;
volMotorOut.textContent = `${volMotorInput.value}%`;
volFxInput.value = settings.volFx ?? 70;
volFxOut.textContent = `${volFxInput.value}%`;

volMotorInput.addEventListener('input', () => {
  settings.volMotor = Number(volMotorInput.value);
  volMotorOut.textContent = `${settings.volMotor}%`;
  store.set('ar-settings', settings);
});

volFxInput.addEventListener('input', () => {
  settings.volFx = Number(volFxInput.value);
  volFxOut.textContent = `${settings.volFx}%`;
  store.set('ar-settings', settings);
  blip(880, 0.08, 0.05); // muestra de cómo suena ese nivel
});

document.getElementById('settings-btn').addEventListener('click', () => {
  releaseKeys();
  settingsDialog.showModal();
});

document.getElementById('close-settings').addEventListener('click', () => settingsDialog.close());
