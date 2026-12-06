'use strict';

// Audio: todo sintetizado con WebAudio, ningún archivo de sonido.
// El contexto se crea en el primer keydown (requisito de los browsers).

let AC = null;
let engine = null;
let horn = null;
let lastGlug = 0;

// Volúmenes del jugador (0–100 en settings): motor y efectos por separado
const motorVol = () => (settings.volMotor ?? 30) / 100;
const fxVol = () => (settings.volFx ?? 70) / 100;

function initAudio() {
  if (AC) {
    if (AC.state === 'suspended') AC.resume();
    return;
  }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  const osc = AC.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 70;
  const filter = AC.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 650;
  const gain = AC.createGain();
  gain.gain.value = 0;
  osc.connect(filter).connect(gain).connect(AC.destination);
  osc.start();
  engine = { osc, gain };
}

// El motor sube de tono con la velocidad y "cambia" solo (caja automática audible)
function updateEngineSound(fSpd, maxPx) {
  if (!engine) return;
  const now = AC.currentTime;
  if (!engineOn) {
    engine.gain.gain.setTargetAtTime(0, now, gameOver ? 0.45 : 0.08); // muerto: se apaga despacio
    return;
  }
  const s = Math.abs(fSpd);
  const { ix: gearIx, frac } = autoGear(s, maxPx);
  const A = CFG.audio;
  const freq = A.motorFrecuenciaBase + gearIx * A.motorFrecuenciaPorCambio + frac * A.motorRangoFrecuencia + (sport ? A.motorExtraSport : 0);
  const vol = Math.min(0.025 + s * 0.006 + (keys.up ? 0.025 : 0), CFG.audio.volumenMotorMax) * motorVol();
  engine.osc.frequency.setTargetAtTime(freq, now, 0.06);
  engine.gain.gain.setTargetAtTime(vol, now, 0.08);
}

function ignitionSound() {
  if (!AC) return;
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = 'sawtooth';
  const now = AC.currentTime;
  o.frequency.setValueAtTime(50, now);
  o.frequency.exponentialRampToValueAtTime(160, now + 0.45);
  o.frequency.exponentialRampToValueAtTime(75, now + 0.8);
  const v = motorVol(); // es el motor: sigue al volumen del motor, no al de efectos
  if (v <= 0.0005) return;
  g.gain.setValueAtTime(0.001, now);
  g.gain.exponentialRampToValueAtTime(0.09 * v, now + 0.15);
  g.gain.exponentialRampToValueAtTime(0.02 * v, now + 0.8);
  o.connect(g).connect(AC.destination);
  o.start(now);
  o.stop(now + 0.85);
}

// El motor se muere: el tono cae hasta abajo mientras el volumen se apaga
function engineDieSound() {
  if (!engine) return;
  engine.osc.frequency.setTargetAtTime(22, AC.currentTime, 0.3);
}

// Burro de arranque que gira sin arrancar: tres "rr" graves
function crankSound() {
  if (!AC) return;
  const v = motorVol();
  if (v <= 0.0005) return;
  for (let i = 0; i < 3; i++) {
    const o = AC.createOscillator();
    const g = AC.createGain();
    o.type = 'sawtooth';
    o.frequency.value = 48;
    o.connect(g).connect(AC.destination);
    const at = AC.currentTime + i * 0.19;
    g.gain.setValueAtTime(0.001, at);
    g.gain.exponentialRampToValueAtTime(0.08 * v, at + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.15);
    o.start(at);
    o.stop(at + 0.16);
  }
}

function startHorn() {
  if (!AC) return;
  stopHorn();
  const gain = AC.createGain();
  gain.gain.value = 0;
  gain.connect(AC.destination);
  const o1 = AC.createOscillator();
  const o2 = AC.createOscillator();
  o1.type = o2.type = 'triangle';
  o1.frequency.value = CFG.audio.bocinaNotas[0]; // do + mi: bocina alegre
  o2.frequency.value = CFG.audio.bocinaNotas[1];
  o1.connect(gain);
  o2.connect(gain);
  o1.start();
  o2.start();
  gain.gain.setTargetAtTime(CFG.audio.volumenBocina * fxVol(), AC.currentTime, 0.01);
  horn = { gain, o1, o2 };
}

function stopHorn() {
  if (!horn) return;
  const { gain, o1, o2 } = horn;
  const now = AC.currentTime;
  gain.gain.setTargetAtTime(0, now, 0.03);
  o1.stop(now + 0.25);
  o2.stop(now + 0.25);
  horn = null;
}

function blip(freq, dur = 0.09, vol = 0.06, type = 'sine') {
  if (!AC) return;
  vol *= fxVol();
  if (vol <= 0.0005) return;
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = type;
  o.frequency.value = freq;
  o.connect(g).connect(AC.destination);
  const now = AC.currentTime;
  g.gain.setValueAtTime(vol, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + dur);
  o.start(now);
  o.stop(now + dur + 0.02);
}

function clickSound() { blip(1400, 0.05, 0.05, 'square'); }

// Relé del guiño: clic (prende) y clac (apaga), como el tic-tac del auto
function relayClick(phase) { blip(phase ? 1250 : 950, 0.03, 0.045, 'square'); }

// ---------- Voz ----------
// speechSynthesis viene en el browser: no hay archivos que bajar y funciona
// en file:// y sin internet. Sirve para los avisos importantes, porque a los
// 6 años se escucha mucho mejor de lo que se lee.
const TTS = window.speechSynthesis || null;
let chosenVoice = null;

function pickVoice() {
  if (!TTS) return null;
  if (chosenVoice) return chosenVoice;
  const voices = TTS.getVoices(); // puede venir vacío hasta que el browser las carga
  const prefer = ['es-ar', 'es-419', 'es-mx', 'es-us', 'es-es', 'es'];
  for (const p of prefer) {
    const v = voices.find((x) => x.lang && x.lang.replace('_', '-').toLowerCase().startsWith(p));
    if (v) { chosenVoice = v; return v; }
  }
  return null;
}

if (TTS) TTS.onvoiceschanged = () => { chosenVoice = null; pickVoice(); };

function speak(text) {
  if (!TTS || !settings.voz) return;
  const vol = fxVol();
  if (vol <= 0.02) return; // con los efectos en silencio tampoco habla
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice();
  if (v) u.voice = v;
  u.lang = (v && v.lang) || 'es-AR';
  u.rate = CFG.audio.vozVelocidad;
  u.pitch = CFG.audio.vozTono;
  u.volume = vol;
  if (TTS.speaking) TTS.cancel(); // que no se encimen dos avisos
  TTS.speak(u);
}

function dingFull() {
  blip(CFG.audio.dingNotas[0], 0.12, 0.07);
  if (!AC) return;
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = 'sine';
  o.frequency.value = CFG.audio.dingNotas[1];
  o.connect(g).connect(AC.destination);
  const at = AC.currentTime + 0.13;
  g.gain.setValueAtTime(0.07 * Math.max(fxVol(), 0.01), at);
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
  o.start(at);
  o.stop(at + 0.2);
}
