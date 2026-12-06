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

const settings = store.get('ar-settings', { maxSpeed: 130, drift: false, volMotor: 30, volFx: 70, voz: true, asistencia: false });
const saved = store.get('ar-progress', { total: 0, trip: 0, fuel: 100 });

const car = { x: 0, y: 0, h: Math.PI, vx: 0, vy: 0, w: 0 }; // w: velocidad de giro propia (rad/frame), la del trompo

let fuel = saved.fuel;
let odoTotal = saved.total;  // metros
let odoTrip = saved.trip;    // metros
let driftScore = 0;
let slipLat = 0;      // deslizamiento lateral del último frame (lo usan las huellas)
let gear = 'P';
let sport = false; // palanca en S: la caja estira las marchas y el auto empuja más
let gearNum = 0;  // marcha de la caja automática: 1–4 en D, 0 en P/R/N
let rpm = 0;          // vueltas del motor (simuladas, para el tacómetro)
let engineTemp = 0;   // temperatura del motor 0..1 (0.5 = mitad del reloj)
let overheatT = 0;    // segundos que le faltan al motor recalentado para enfriarse (0 = no está recalentado)
let overheatFrom = 0; // temperatura a la que se recalentó (de ahí baja la aguja)
let turnSignal = null; // guiño puesto: 'L', 'R' o null
let hazard = false;    // balizas: las dos flechas juntas
let blinkOn = false;   // fase del relé de guiños y balizas (la comparten HUD y auto)
let turnSteered = false; // ya dobló hacia el lado del guiño (para apagarlo solo)
let turnPhase = -1;      // fase del relé del guiño, para el clic-clac
let sweepStart = -Infinity; // instante en que arrancó el barrido de agujas
let stillTime = 2;
let engineOn = false; // siempre arranca apagado
let brakingDown = false; // 'abajo' presionado mientras iba hacia adelante → solo frena
let brakingUp   = false; // 'arriba' presionado mientras iba hacia atrás  → solo frena
let lights = 0; // 0 apagadas · 1 posición · 2 bajas · 3 altas (el inicial sale de CFG.inicio)
let refueling = false;
let gameOver = false;      // se acabó la nafta: motor muerto hasta recargar la página
let reserveWarned = false; // ya avisó por voz que entró en reserva
let fullLatch = false;       // tanque lleno: no recargar hasta alejarse del surtidor
let fullMsgUntil = 0;
let displaySpeed = 0;
let t = 0; // segundos de juego
let assistPit = null;     // asistencia en pits: null, 'in' (al box), 'stop' (en el box), 'out' (a la pista)
let pitUpReleased = false; // en el box: ya soltó el acelerador (apretarlo de nuevo sale)
let wrongWay = false;  // cartel de contramano a la vista
let wrongWayT = 0;     // segundos acumulados de contramano (histéresis del cartel)
let lapCount = 0;
let lapSide = 'L';   // lado respecto a CX en la recta del fondo
let lapReady = false; // true recién cuando el auto pasó por el lado derecho de la pista

function saveProgress() {
  if (gameOver) return; // endGame() ya dejó guardada la partida nueva
  store.set('ar-progress', { total: odoTotal, trip: odoTrip, fuel });
}
// el setInterval de guardado se arma en start() con CFG.juego.guardarProgresoMs
window.addEventListener('beforeunload', saveProgress);
