'use strict';

// Estado mutable compartido del juego + persistencia en localStorage.
// Física, render, HUD y audio leen y asignan estas variables directo.

const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? Object.assign({}, fallback, JSON.parse(raw)) : fallback;
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* sin storage */ }
  },
};

let hasStoredSettings = false;
let hasStoredProgress = false;
try {
  hasStoredSettings = localStorage.getItem('ar-settings') !== null;
  hasStoredProgress = localStorage.getItem('ar-progress') !== null;
} catch (e) { /* sin storage */ }

const settings = store.get('ar-settings', { maxSpeed: 130, drift: false, volMotor: 30, volFx: 70, voz: true });
const saved = store.get('ar-progress', { total: 0, trip: 0, fuel: 100 });

const car = { x: 0, y: 0, h: Math.PI, vx: 0, vy: 0 };

let fuel = saved.fuel;
let odoTotal = saved.total;  // metros
let odoTrip = saved.trip;    // metros
let driftScore = 0;
let slipLat = 0;      // deslizamiento lateral del último frame (lo usan las huellas)
let gear = 'P';
let stillTime = 2;
let engineOn = true;  // el valor inicial real sale de CFG.inicio en start()
let brakingDown = false; // 'abajo' presionado mientras iba hacia adelante → solo frena
let brakingUp   = false; // 'arriba' presionado mientras iba hacia atrás  → solo frena
let lightsOn = false; // ídem
let refueling = false;
let fullLatch = false;       // tanque lleno: no recargar hasta alejarse del surtidor
let fullMsgUntil = 0;
let displaySpeed = 0;
let t = 0; // segundos de juego
let lapCount = 0;
let lapSide = 'L';   // lado respecto a CX en la recta del fondo
let lapReady = false; // true recién cuando el auto pasó por el lado derecho de la pista

function saveProgress() {
  store.set('ar-progress', { total: odoTotal, trip: odoTrip, fuel });
}
// el setInterval de guardado se arma en start() con CFG.juego.guardarProgresoMs
window.addEventListener('beforeunload', saveProgress);
