// Configuración de Auto Rojo — editá los valores y guardá: el juego los
// toma solo, sin recargar la página (revisa este archivo cada 2 segundos).
// Unidades: Px = píxeles · PxF = píxeles por frame (a 60 fps) · Kmh = km/h
window.GAME_CONFIG = {
  "inicio": {
    "motorEncendido": true,
    "lucesEncendidas": false,
    "naftaInicial": 100
  },
  "juego": {
    "velocidadMaxPorDefectoKmh": 130,
    "margenBordePx": 34,
    "reboteBorde": 0.3,
    "guardarProgresoMs": 3000,
    "releerConfigMs": 2000
  },
  "fisica": {
    "aceleracion": 0.1,
    "curvaAceleracion": 1.2,
    "frenado": 0.05,
    "umbralFrenoVsReversaPxF": 0.3,
    "aceleracionReversa": 0.08,
    "velocidadMaxReversaPxF": 1.8,
    "rozamientoRodadura": 0.004,
    "desaceleracionExcesoPxF": 0.08,
    "agarreLateralFirme": 0.3,
    "agarreLateralDerrape": 0.085,
    "coefGiro": 0.045,
    "velocidadRefGiroPxF": 2.2,
    "reduccionGiroAltaVelocidad": 0.25,
    "velocidadMinimaGiroPxF": 0.08
  },
  "pasto": {
    "factorVelocidadMax": 0.45,
    "factorAceleracion": 0.7,
    "factorAgarre": 0.55
  },
  "derrape": {
    "umbralSlipPxF": 0.7,
    "puntosPorSlip": 1.2
  },
  "frenoMano": {
    "frenadoPxF": 0.02,
    "factorAgarre": 0.22
  },
  "huellas": {
    "umbralSlipPxF": 0.3,
    "opacidadMax": 0.55,
    "anchoPx": 4,
    "desvanecerCadaSeg": 0.6,
    "desvanecerCantidad": 0.04
  },
  "caja": {
    "segundosHastaP": 1.5,
    "umbralMovimientoPxF": 0.12,
    "umbralReversaPxF": 0.05
  },
  "nafta": {
    "consumoRalentiPorFrame": 0.0009,
    "consumoAceleradorPorFrame": 0.0055,
    "cargaPorFrame": 0.28,
    "radioCargaPx": 70,
    "reservaPorciento": 15,
    "velocidadMaxSinNaftaPxF": 1.1,
    "factorAceleracionSinNafta": 0.45,
    "segundosEntreGlugs": 0.45,
    "segundosCartelLleno": 2.5
  },
  "pista": {
    "margenSuperiorPx": 46,
    "margenInferiorPx": 150,
    "margenLateralPx": 56,
    "anchoMinPx": 96,
    "anchoMaxPx": 150,
    "anchoFactor": 0.46,
    "radioEsquinaMaxPx": 260,
    "radioEsquinaFactor": 0.55
  },
  "pits": {
    "anchoCarrilPx": 52,
    "separacionPastoPx": 20,
    "anchoRamaPx": 72,
    "largoMaxMedioCarrilPx": 330,
    "umbralDetencionPxF": 0.25
  },
  "auto": {
    "anchoPx": 24,
    "largoPx": 48
  },
  "audio": {
    "volumenMotorMax": 0.09,
    "volumenBocina": 0.12,
    "motorFrecuenciaBase": 65,
    "motorFrecuenciaPorCambio": 12,
    "motorRangoFrecuencia": 75,
    "motorFrecuenciaTosido": 55,
    "bocinaNotas": [523, 659],
    "dingNotas": [880, 1318],
    "vozVelocidad": 0.95,
    "vozTono": 1.1
  }
};
