'use strict';

// Ciclo de vida de la configuración: respaldo, merge y recarga en caliente.
// Los valores editables viven en js/config.js (window.GAME_CONFIG), cargado
// con <script> para que funcione también abriendo index.html directo
// (file://), donde fetch de archivos locales está bloqueado.

// Respaldo por si config.js falta o está roto
const DEFAULT_CFG = {
  inicio: { lucesEncendidas: false, naftaInicial: 100 },
  juego: {
    velocidadMaxPorDefectoKmh: 130, margenBordePx: 34, reboteBorde: 0.3,
    guardarProgresoMs: 3000, releerConfigMs: 2000,
  },
  fisica: {
    aceleracion: 0.1, curvaAceleracion: 1.2, frenado: 0.05,
    umbralFrenoVsReversaPxF: 0.3, aceleracionReversa: 0.08,
    velocidadMaxReversaPxF: 1.8, rozamientoRodadura: 0.004,
    desaceleracionExcesoPxF: 0.08,
    agarreLateralFirme: 0.3, agarreLateralDerrape: 0.085,
    coefGiro: 0.045, velocidadRefGiroPxF: 2.2,
    reduccionGiroAltaVelocidad: 0.25, velocidadMinimaGiroPxF: 0.08, respuestaGiro: 0.15, agarreMaxPxF2: 0.3,
  },
  pasto: { factorVelocidadMax: 0.45, factorAceleracion: 0.7, factorAgarre: 0.55 },
  derrape: { umbralSlipPxF: 0.7, puntosPorSlip: 1.2 },
  frenoMano: { frenadoPxF: 0.008, factorAgarre: 0.22, empujeCola: 0.0002, factorVolante: 0.5 },
  asistencia: { agarreCurvaPxF2: 0.2, margenLineaPx: 30, anticipacionPx: 110, ganancia: 2.5 },
  contramano: { velocidadMinKmh: 5, segundosParaAvisar: 0.6 },
  chispas: { umbralSlipPxF: 0.9, porSlip: 4, maxPorFrame: 4, velocidadPxF: 2.2, vidaSeg: 0.35, maxChispas: 220 },
  huellas: {
    umbralSlipPxF: 0.3, opacidadMax: 0.55, anchoPx: 4,
    desvanecerCadaSeg: 0.6, desvanecerCantidad: 0.04,
  },
  caja: { segundosHastaP: 1.5, umbralMovimientoPxF: 0.12, umbralReversaPxF: 0.05, sportFactorAceleracion: 1.3 },
  nafta: {
    consumoRalentiPorFrame: 0.0009, consumoAceleradorPorFrame: 0.0055,
    cargaPorFrame: 0.28, radioCargaPx: 70, reservaPorciento: 15, tanqueAlReiniciar: 50,
    segundosEntreGlugs: 0.45, segundosCartelLleno: 2.5,
  },
  pista: {
    margenSuperiorPx: 46, margenInferiorPx: 215, margenLateralPx: 56,
    anchoMinPx: 96, anchoMaxPx: 150, anchoFactor: 0.46,
    radioEsquinaMaxPx: 260, radioEsquinaFactor: 0.55,
  },
  pits: {
    anchoCarrilPx: 52, anchoMuroPx: 20, largoMaxCurvaPx: 190,
    largoMaxMedioCarrilPx: 330, umbralDetencionPxF: 0.25, velocidadMaxKmh: 60,
  },
  tablero: {
    rpmRalenti: 850, rpmCambioMin: 1800, rpmCambioMax: 6000, rpmSportMin: 2500, rpmSportMax: 7200, rpmMax: 8000,
    zonaRojaDesde: 6500, suavizadoAguja: 0.18, barridoSeg: 1.4,
    tempCalienteSeg: 60, tempEnfriaSeg: 180,
    tempRojaDesde: 0.85, tempPastoSeg: 8, tempBajaPistaSeg: 15, enfriadoRecalentadoSeg: 5, guinoMs: 420,
  },
  auto: { anchoPx: 24, largoPx: 48, formula1SiMaxSuperaKmh: 275 },
  audio: {
    volumenMotorMax: 0.09, volumenBocina: 0.12,
    motorFrecuenciaBase: 65, motorFrecuenciaPorCambio: 12,
    motorRangoFrecuencia: 75, motorExtraSport: 18,
    bocinaNotas: [523, 659], dingNotas: [880, 1318],
    vozVelocidad: 0.95, vozTono: 1.1,
  },
};

let CFG = DEFAULT_CFG;

function mergeCfg(def, over) {
  const out = {};
  for (const key of Object.keys(def)) {
    out[key] = Object.assign({}, def[key], over && over[key]);
  }
  return out;
}

let lastCfgText = null;

function applyConfig() {
  if (!window.GAME_CONFIG) return false;
  const text = JSON.stringify(window.GAME_CONFIG);
  if (text === lastCfgText) return false;
  CFG = mergeCfg(DEFAULT_CFG, window.GAME_CONFIG);
  lastCfgText = text;
  return true;
}

// Aviso visible cuando config.js está roto (error de sintaxis, etc.)
let cfgWarningEl = null;
function showCfgWarning(broken) {
  if (!cfgWarningEl) {
    cfgWarningEl = document.createElement('div');
    cfgWarningEl.className = 'cfg-warning';
    cfgWarningEl.textContent = '⚠️ js/config.js tiene un error de sintaxis — usando la última config válida';
    document.body.appendChild(cfgWarningEl);
  }
  cfgWarningEl.hidden = !broken;
}

applyConfig();
if (!window.GAME_CONFIG) showCfgWarning(true); // roto ya desde el arranque

// Recarga en caliente: reinyecta config.js cada 2 segundos; si el archivo
// cambió, lo aplica al toque (sin F5)
let cfgReloadCount = 0;
setInterval(() => {
  const prev = window.GAME_CONFIG;
  window.GAME_CONFIG = null; // centinela: si config.js falla, queda en null
  const tag = document.createElement('script');
  tag.src = `js/config.js?v=${++cfgReloadCount}`;
  const done = () => {
    tag.remove();
    if (!window.GAME_CONFIG) {
      window.GAME_CONFIG = prev; // archivo roto: conservamos la config anterior
      showCfgWarning(true);
      return;
    }
    showCfgWarning(false);
    if (applyConfig()) {
      CAR_W = CFG.auto.anchoPx;
      CAR_H = CFG.auto.largoPx;
      layout(); // re-dibuja pista y pits por si cambió la geometría
      console.info('config.js recargado ✓');
    }
  };
  tag.onload = done;
  tag.onerror = done;
  document.head.appendChild(tag);
}, CFG.juego.releerConfigMs);
