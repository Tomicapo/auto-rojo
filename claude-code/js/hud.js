'use strict';

// Tablero (HUD) y diálogo de configuración: todo lo que es DOM.

const settingsDialog = document.getElementById('settings');

const el = {
  speed: document.getElementById('speed'),
  odoTotal: document.getElementById('odo-total'),
  odoTrip: document.getElementById('odo-trip'),
  needle: document.getElementById('fuel-needle'),
  reserve: document.getElementById('reserve'),
  gears: [...document.querySelectorAll('#gear-box span')],
  driftChip: document.getElementById('drift-chip'),
  driftScore: document.getElementById('drift-score'),
  lightsChip: document.getElementById('lights-chip'),
  handChip: document.getElementById('hand-chip'),
  lapWidget: document.getElementById('lap-widget'),
  lapNum: document.getElementById('lap-num'),
};

function updateHUD() {
  el.speed.textContent = Math.round(Math.abs(displaySpeed) * PX_TO_KMH);
  el.odoTotal.textContent = (odoTotal / 1000).toFixed(1);
  el.odoTrip.textContent = (odoTrip / 1000).toFixed(2);
  el.needle.style.transform = `translateX(-50%) rotate(${(fuel / 100) * 104 - 52}deg)`;
  el.reserve.classList.toggle('on', fuel < CFG.nafta.reservaPorciento);
  el.gears.forEach((s) => s.classList.toggle('active', s.dataset.g === gear));
  el.driftChip.hidden = !settings.drift; // en modo firme no se muestra el puntaje
  el.driftScore.textContent = Math.floor(driftScore);
  el.lightsChip.classList.toggle('on', lightsOn);
  el.handChip.classList.toggle('on', keys.hand);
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
  engineOn = !engineOn;
  ignitionBtn.classList.toggle('on', engineOn);
  ignitionBtn.blur();
  if (engineOn) ignitionSound();
  else clickSound();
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
});

driftToggle.addEventListener('change', () => {
  settings.drift = driftToggle.checked;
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
