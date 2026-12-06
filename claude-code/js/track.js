'use strict';

// Geometría de la pista y los pits + pintado del fondo estático.
// El fondo se dibuja en un canvas offscreen (bg) solo cuando cambia el
// layout; el loop lo copia entero cada frame.

// La pista es un rectángulo redondeado: rectas en los cuatro lados y
// curvas pronunciadas en las esquinas. *_RX/*_RY son semiextensiones.
let W, H, CX, CY, OUTER_RX, OUTER_RY, TRACK_W, INNER_RX, INNER_RY, CORNER_R, CORNER_R_IN;
let MID_RX, MID_RY, MID_R; // línea central del asfalto
let RACE_RX, RACE_RY, RACE_R; // línea de carrera (la sigue la asistencia)
const PIT = {};
const bg = document.createElement('canvas');

function layout() {
  // El auto se guarda relativo a la pista vieja y se reubica en la nueva
  const carPos = CX === undefined ? null : trackCoords(car.x, car.y);

  W = canvas.width = window.innerWidth;
  H = canvas.height = window.innerHeight;

  const T = CFG.pista;
  const mTop = T.margenSuperiorPx, mBot = T.margenInferiorPx, mX = T.margenLateralPx;
  CX = W / 2;
  CY = mTop + (H - mTop - mBot) / 2;
  OUTER_RX = Math.max((W - 2 * mX) / 2, 260);
  OUTER_RY = Math.max((H - mTop - mBot) / 2, 180);
  TRACK_W = Math.round(Math.min(T.anchoMaxPx, Math.max(T.anchoMinPx, Math.min(OUTER_RX, OUTER_RY) * T.anchoFactor)));
  INNER_RX = OUTER_RX - TRACK_W;
  INNER_RY = OUTER_RY - TRACK_W;
  CORNER_R = Math.round(Math.min(T.radioEsquinaMaxPx, Math.min(OUTER_RX, OUTER_RY) * T.radioEsquinaFactor));
  CORNER_R_IN = Math.max(CORNER_R - TRACK_W, 34);
  // Las curvas de adentro y de afuera pueden no ser concéntricas (el radio
  // interno tiene mínimo): la central usa el punto medio de sus centros.
  MID_RX = OUTER_RX - TRACK_W / 2;
  MID_RY = OUTER_RY - TRACK_W / 2;
  MID_R = MID_RX - ((OUTER_RX - CORNER_R) + (INNER_RX - CORNER_R_IN)) / 2;
  computeRaceLine();

  // Calle de pits, como en un circuito de verdad: carril recto paralelo a la
  // recta de abajo, separado de la pista por el muro de boxes, con curvas en
  // S de entrada (a la derecha: la carrera va hacia la izquierda) y de salida
  // que nacen y mueren sobre el asfalto de la pista. Del lado de adentro, el
  // playón de trabajo y la fila de garajes; el surtidor, frente al del medio.
  const laneH = CFG.pits.anchoCarrilPx;
  const trackIn = CY + INNER_RY;             // borde interno de la recta de abajo
  PIT.trackIn = trackIn;
  PIT.y2 = trackIn - CFG.pits.anchoMuroPx;
  PIT.y1 = PIT.y2 - laneH;
  PIT.laneY = (PIT.y1 + PIT.y2) / 2;
  PIT.halfW = laneH / 2;
  // Centro del carril donde se funde con la pista: el borde de arriba queda
  // sobre el pianito (lo tapa) y el de abajo no llega a la línea central
  PIT.mergeY = trackIn + laneH / 2 - 4;
  // La media recta interna se reparte entre el carril, la curva en S y el
  // tramo donde la línea de entrada/salida se afina hasta el borde
  const straightHalf = INNER_RX - CORNER_R_IN;
  PIT.curve = Math.round(Math.min(CFG.pits.largoMaxCurvaPx, Math.max(80, straightHalf * 0.3)));
  PIT.taper = Math.round(Math.max(20, Math.min(PIT.curve * 0.6, straightHalf - 8 - PIT.curve - 90)));
  const half = Math.max(90, Math.min(CFG.pits.largoMaxMedioCarrilPx, straightHalf - 8 - PIT.curve - PIT.taper));
  PIT.x1 = CX - half;
  PIT.x2 = CX + half;
  PIT.apronY = PIT.y1 - 38;                  // playón de trabajo: entra el surtidor parado
  PIT.garageY = PIT.apronY - 30;             // fondo de la fila de garajes
  PIT.path = pitLanePath();
  // Largo recorrido hasta cada punto de la polilínea (para seguirla y frenar)
  PIT.pathS = [0];
  for (let i = 1; i < PIT.path.length; i++) {
    const [ax, ay] = PIT.path[i - 1], [bx, by] = PIT.path[i];
    PIT.pathS.push(PIT.pathS[i - 1] + Math.hypot(bx - ax, by - ay));
  }
  // Zona del limitador: desde que el centro del carril deja el asfalto de la
  // pista hasta que vuelve. Ahí van las líneas de velocidad pintadas.
  PIT.iZoneIn = PIT.path.findIndex(([, y]) => y < trackIn);
  PIT.iZoneOut = PIT.path.length - 1 - [...PIT.path].reverse().findIndex(([, y]) => y < trackIn);
  PIT.sZoneIn = PIT.pathS[PIT.iZoneIn];
  PIT.sZoneOut = PIT.pathS[PIT.iZoneOut];
  PIT.stopX = CX;
  PIT.stopY = PIT.laneY;
  PIT.sStop = pitNearest(PIT.stopX, PIT.stopY).s;
  PIT.pumpX = CX + 44;                       // al lado del box, sobre el playón
  PIT.pumpY = PIT.y1 - 3;
  PIT.boxX1 = CX - 34;                       // box del equipo en el playón (auto + surtidor)
  PIT.boxX2 = CX + 64;

  bg.width = W;
  bg.height = H;
  paintBackground();

  // Redimensionar borra las huellas: arrancamos el trazo de cero
  marks.width = W;
  marks.height = H;
  lastWheels = null;
  sparks.length = 0; // quedarían flotando donde estaba el auto

  if (carPos) [car.x, car.y] = trackPoint(carPos);
  car.x = Math.min(Math.max(car.x, 40), W - 40);
  car.y = Math.min(Math.max(car.y, 40), H - 40);
}

// ---------- Posición relativa a la pista (para el resize) ----------
// trackCoords() describe un punto con la geometría actual y trackPoint() lo
// vuelve a píxeles con la nueva. Rumbo y velocidad no se tocan: el punto cae
// en el mismo tramo, con la misma tangente.
// - Pista: tramo (recta o curva) del rectángulo de la línea central, cuánto se
//   avanzó en él y la distancia a la central, proporcional al ancho de la
//   pista. Fuera del asfalto se conservan los px que se pasó del borde.
// - Carril de pits y playón: en px, porque sus anchos no dependen de la
//   pantalla. El tramo recto del carril se mide desde el box (CX), así un
//   auto parado en el surtidor sigue ahí.
function trackCoords(x, y) {
  if (x >= PIT.x1 && x <= PIT.x2 && y >= PIT.apronY && y <= PIT.y1) {
    return { k: 'apron', dx: x - CX, dy: y - PIT.y1 };
  }
  if (y < PIT.trackIn && onPitLane(x, y)) {
    let best = null;
    for (let i = 1; i < PIT.path.length; i++) {
      const [ax, ay] = PIT.path[i - 1], [bx, by] = PIT.path[i];
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
      const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (len * len)));
      const d = Math.hypot(x - ax - f * dx, y - ay - f * dy);
      if (!best || d < best.d) best = { d, i, f, lat: ((x - ax) * dy - (y - ay) * dx) / len };
    }
    return { k: 'pit', i: best.i, f: best.f, lat: best.lat, dx: x - CX };
  }
  const half = TRACK_W / 2, ax = MID_RX - MID_R, ay = MID_RY - MID_R;
  const dx = x - CX, dy = y - CY;
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  const qx = Math.abs(dx) - ax, qy = Math.abs(dy) - ay;
  if (qx > 0 && qy > 0) return { k: 'corner', sx, sy, a: Math.atan2(qy, qx), lat: Math.hypot(qx, qy) - MID_R, half };
  if (qx > qy) return { k: 'side', sx, f: ay > 0 ? dy / ay : 0, lat: Math.abs(dx) - MID_RX, half };
  return { k: 'end', sy, f: ax > 0 ? dx / ax : 0, lat: Math.abs(dy) - MID_RY, half };
}

function trackPoint(p) {
  if (p.k === 'apron') {
    return [Math.min(Math.max(CX + p.dx, PIT.x1), PIT.x2), PIT.y1 + p.dy];
  }
  if (p.k === 'pit') {
    const i = Math.min(p.i, PIT.path.length - 1);
    const [ax, ay] = PIT.path[i - 1], [bx, by] = PIT.path[i];
    const len = Math.hypot(bx - ax, by - ay);
    const nx = (by - ay) / len, ny = -(bx - ax) / len;
    if (ax === PIT.x2 && bx === PIT.x1) { // recta del carril
      return [Math.min(Math.max(CX + p.dx, PIT.x1), PIT.x2) + nx * p.lat, ay + ny * p.lat];
    }
    return [ax + p.f * (bx - ax) + nx * p.lat, ay + p.f * (by - ay) + ny * p.lat];
  }
  const half = TRACK_W / 2, ax = MID_RX - MID_R, ay = MID_RY - MID_R;
  const lat = Math.abs(p.lat) <= p.half
    ? p.lat * half / p.half
    : Math.sign(p.lat) * (half + Math.abs(p.lat) - p.half);
  if (p.k === 'corner') {
    const r = Math.max(0, MID_R + lat);
    return [CX + p.sx * (ax + Math.cos(p.a) * r), CY + p.sy * (ay + Math.sin(p.a) * r)];
  }
  if (p.k === 'side') return [CX + p.sx * Math.max(0, MID_RX + lat), CY + p.f * ay];
  return [CX + p.f * ax, CY + p.sy * Math.max(0, MID_RY + lat)];
}

// ---------- Superficies ----------
// Distancia con signo a un rectángulo redondeado centrado en (CX, CY)
function rrDist(x, y, hx, hy, r) {
  const qx = Math.abs(x - CX) - (hx - r);
  const qy = Math.abs(y - CY) - (hy - r);
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(ox, oy) - r;
}

function insideRR(x, y, hx, hy, r) {
  return rrDist(x, y, hx, hy, r) <= 0;
}

// Línea de carrera, como la de un piloto: pegada al borde de afuera en las
// rectas y, en las curvas, el arco más abierto que entra en la pista (entra
// por afuera, se acerca al vértice de adentro y sale por afuera). Con más
// radio la curva se aguanta a más velocidad y hay que frenar menos. Es otro
// rectángulo redondeado: se busca el radio más grande cuyo arco quede a
// `margenLineaPx` de los dos bordes.
function computeRaceLine() {
  const m = CFG.asistencia.margenLineaPx;
  RACE_RX = OUTER_RX - m;
  RACE_RY = OUTER_RY - m;
  const fits = (r, rx = RACE_RX, ry = RACE_RY) => {
    const ax = rx - r, ay = ry - r;
    for (let i = 0; i <= 30; i++) {
      const a = (i / 30) * Math.PI / 2;
      const x = CX + ax + r * Math.cos(a), y = CY + ay + r * Math.sin(a);
      if (rrDist(x, y, OUTER_RX, OUTER_RY, CORNER_R) > -m + 0.5) return false;
      if (rrDist(x, y, INNER_RX, INNER_RY, CORNER_R_IN) < m - 0.5) return false;
    }
    return true;
  };
  for (let r = Math.min(RACE_RX, RACE_RY); r >= MID_R; r -= 2) {
    if (fits(r)) {
      RACE_R = r;
      // Si el tope fue el ancho (los extremos son semicírculos), el arco
      // todavía tiene lugar: se corre hacia adentro, con el mismo radio, hasta
      // quedar a `m` de las esquinas de adentro, que son los vértices.
      if (r === Math.min(RACE_RX, RACE_RY)) {
        if (RACE_RX > RACE_RY) while (RACE_RX - 1 >= r && fits(r, RACE_RX - 1, RACE_RY)) RACE_RX -= 1;
        else if (RACE_RY > RACE_RX) while (RACE_RY - 1 >= r && fits(r, RACE_RX, RACE_RY - 1)) RACE_RY -= 1;
      }
      return;
    }
  }
  RACE_RX = MID_RX; RACE_RY = MID_RY; RACE_R = MID_R; // no entra: la central
}

function onRoad(x, y) {
  if (insideRR(x, y, OUTER_RX, OUTER_RY, CORNER_R) && !insideRR(x, y, INNER_RX, INNER_RY, CORNER_R_IN)) return true;
  if (x >= PIT.x1 && x <= PIT.x2 && y >= PIT.apronY && y <= PIT.y1) return true; // playón
  return onPitLane(x, y);
}

// Línea central de la calle de pits, en sentido de carrera: entra por la
// derecha sobre la pista, sube en S al carril, lo recorre y baja en S a la
// pista por la izquierda. Es la misma polilínea que se pinta y que usa la
// física (onPitLane), así lo que se ve como asfalto es asfalto.
function pitLanePath() {
  const L = PIT.curve, yT = PIT.mergeY, yL = PIT.laneY, lead = PIT.taper;
  const pts = [[PIT.x2 + L + lead, yT]];
  const sCurve = (x0, y0, x3, y3) => { // horizontal en las dos puntas
    const xm = (x0 + x3) / 2;
    for (let i = 0; i <= 18; i++) {
      const u = i / 18, v = 1 - u;
      const bx = v * v * v * x0 + 3 * v * v * u * xm + 3 * v * u * u * xm + u * u * u * x3;
      const by = v * v * v * y0 + 3 * v * v * u * y0 + 3 * v * u * u * y3 + u * u * u * y3;
      pts.push([bx, by]);
    }
  };
  sCurve(PIT.x2 + L, yT, PIT.x2, yL);  // entrada
  sCurve(PIT.x1, yL, PIT.x1 - L, yT);  // salida (la recta del carril queda entre las dos)
  pts.push([PIT.x1 - L - lead, yT]);
  return pts;
}

// Punto de la polilínea de pits más cercano: largo recorrido hasta ahí (s)
// y distancia (d). Lo usa la asistencia para seguir el carril.
function pitNearest(x, y) {
  let best = { s: 0, d: Infinity };
  for (let i = 1; i < PIT.path.length; i++) {
    const [ax, ay] = PIT.path[i - 1], [bx, by] = PIT.path[i];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    const d = Math.hypot(x - ax - k * dx, y - ay - k * dy);
    if (d < best.d) best = { s: PIT.pathS[i - 1] + k * Math.sqrt(len2), d };
  }
  return best;
}

// Punto de la polilínea a un largo recorrido s
function pitPointAt(s) {
  const S = PIT.pathS, p = PIT.path;
  if (s <= 0) return p[0];
  for (let i = 1; i < p.length; i++) {
    if (S[i] >= s) {
      const k = (s - S[i - 1]) / (S[i] - S[i - 1]);
      return [p[i - 1][0] + k * (p[i][0] - p[i - 1][0]), p[i - 1][1] + k * (p[i][1] - p[i - 1][1])];
    }
  }
  return p[p.length - 1];
}

// Zona del limitador de velocidad: el carril fuera del asfalto de la pista y
// el playón de trabajo
function inPitZone(x, y) {
  if (x >= PIT.x1 && x <= PIT.x2 && y >= PIT.apronY && y <= PIT.y1) return true;
  return y < PIT.trackIn && onPitLane(x, y);
}

function onPitLane(x, y) {
  const r = PIT.halfW;
  if (y < PIT.y1 - 1 || y > PIT.mergeY + r || x < PIT.path[PIT.path.length - 1][0] || x > PIT.path[0][0]) return false;
  for (let i = 1; i < PIT.path.length; i++) {
    const [ax, ay] = PIT.path[i - 1], [bx, by] = PIT.path[i];
    const dx = bx - ax, dy = by - ay;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(x - ax - k * dx, y - ay - k * dy) <= r) return true;
  }
  return false;
}

// Punto de la línea central más cercano a (x, y) y la tangente en el
// sentido de carrera (horario en pantalla: la recta de abajo va hacia la
// izquierda, que es como se cuentan las vueltas).
function centerlineNearest(x, y) {
  return rrNearest(x, y, MID_RX, MID_RY, MID_R);
}

// Ídem sobre la línea de carrera (la sigue la asistencia)
function raceNearest(x, y) {
  return rrNearest(x, y, RACE_RX, RACE_RY, RACE_R);
}

function rrNearest(x, y, hx, hy, R) {
  const dx = x - CX, dy = y - CY;
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  const ax = hx - R, ay = hy - R; // centros de las curvas
  const qx = Math.abs(dx) - ax, qy = Math.abs(dy) - ay;
  let nx, ny, px, py, corner = false;
  if (qx > 0 && qy > 0) {        // en una curva
    corner = true;
    const d = Math.hypot(qx, qy);
    nx = sx * qx / d; ny = sy * qy / d;
    px = CX + sx * ax + nx * R; py = CY + sy * ay + ny * R;
  } else if (qx > qy) {          // recta de un costado
    nx = sx; ny = 0; px = CX + sx * hx; py = y;
  } else {                       // recta de arriba o de abajo
    nx = 0; ny = sy; px = x; py = CY + sy * hy;
  }
  return { x: px, y: py, tx: -ny, ty: nx, corner };
}

// ---------- Fondo estático (se pinta en cada layout) ----------
function paintBackground() {
  const b = bg.getContext('2d');
  const rnd = mulberry32(42); // mismo paisaje en cada repintada

  // Pradera
  b.fillStyle = '#8FD49B';
  b.fillRect(0, 0, W, H);
  b.fillStyle = 'rgba(64, 158, 89, 0.22)';
  for (let i = 0; i < 30; i++) {
    const x = rnd() * W, y = rnd() * H, r = 30 + rnd() * 70;
    b.beginPath();
    b.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2);
    b.fill();
  }

  // Asfalto (anillo rectangular con esquinas redondeadas)
  b.fillStyle = '#777D99';
  b.beginPath();
  rrSubpath(b, OUTER_RX, OUTER_RY, CORNER_R);
  rrSubpath(b, INNER_RX, INNER_RY, CORNER_R_IN);
  b.fill('evenodd');

  // Pianitos
  drawKerb(b, OUTER_RX, OUTER_RY, CORNER_R);
  drawKerb(b, INNER_RX, INNER_RY, CORNER_R_IN);

  // Calle de pits: se pinta DESPUÉS de los pianitos, así el carril los
  // corta donde se abre de la pista, como una bifurcación de verdad
  paintPits(b);

  // Línea central punteada de la pista
  b.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  b.lineWidth = 4;
  b.setLineDash([22, 18]);
  b.beginPath();
  rrSubpath(b, OUTER_RX - TRACK_W / 2, OUTER_RY - TRACK_W / 2, CORNER_R - TRACK_W / 2);
  b.stroke();
  b.setLineDash([]);

  // Línea de largada cuadriculada en la recta de abajo
  const cell = 13;
  const startTop = CY + INNER_RY;
  for (let row = 0; row * cell < TRACK_W; row++) {
    for (let col = 0; col < 2; col++) {
      b.fillStyle = (row + col) % 2 === 0 ? '#FFFFFF' : '#4D5270';
      b.fillRect(CX - cell + col * cell, startTop + row * cell, cell, Math.min(cell, TRACK_W - row * cell));
    }
  }

  // Flores en el pasto
  const petals = ['#FF9FB5', '#FFE066', '#FFFFFF'];
  const flowers = Math.round((W * H) / 9000);
  for (let i = 0; i < flowers; i++) {
    const x = 20 + rnd() * (W - 40);
    const y = 20 + rnd() * (H - 40);
    if (onRoad(x, y)) continue;
    if (x > PIT.x1 - PIT.curve - 50 && x < PIT.x2 + PIT.curve + 50 && y > PIT.garageY - 14 && y < PIT.trackIn + 6) continue;
    b.fillStyle = petals[i % petals.length];
    b.beginPath();
    b.arc(x, y, 2.8, 0, Math.PI * 2);
    b.fill();
    b.fillStyle = '#FF9E2C';
    b.beginPath();
    b.arc(x, y, 1.2, 0, Math.PI * 2);
    b.fill();
  }

  // Sol sonriente (en el rincón, fuera de la pista rectangular). El guiño lo
  // dibuja drawSunWink() encima, en cada frame.
  drawSun(b, SUN.x, SUN.y, SUN.r);

  // Arbolitos en los rincones de pasto de abajo y dos adentro de la pista,
  // a los costados de los garajes (el rincón de arriba a la derecha es del
  // título, el contador de vueltas y el engranaje)
  [
    [70, H - 70], [150, H - 38],
    [W - 70, H - 70], [W - 160, H - 36],
    [CX - INNER_RX * 0.62, CY - INNER_RY * 0.35], [CX + INNER_RX * 0.62, CY - INNER_RY * 0.35],
  ].forEach(([x, y]) => drawTree(b, x, y));
}

// ---------- Calle de pits ----------
const ASPHALT = '#777D99';

function strokePath(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}

// La polilínea del carril corrida `d` px hacia un costado (d < 0: el de
// arriba, el de los garajes; d > 0: el de abajo, el del muro)
function offsetPitPath(d) {
  const p = PIT.path;
  return p.map(([x, y], i) => {
    const [ax, ay] = p[Math.max(0, i - 1)], [bx, by] = p[Math.min(p.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, by - ay);
    return [x + ((by - ay) / len) * d, y - ((bx - ax) / len) * d];
  });
}

function paintPits(b) {
  const { x1, x2, y1, y2, apronY, garageY, trackIn } = PIT;
  b.save();

  // Fila de garajes. El del equipo (rojo, como el auto) mide justo su box,
  // con el surtidor adentro; los demás, neutros para que no compitan, se
  // reparten a los costados en garajes grandes.
  const bl = PIT.boxX1, br = PIT.boxX2;
  const garages = [[bl - 4, br + 4, true]];
  for (const [a, z] of [[x1, bl - 4], [br + 4, x2]]) {
    const n = Math.max(1, Math.round((z - a) / 100)), w = (z - a) / n;
    for (let i = 0; i < n; i++) garages.push([a + i * w, a + (i + 1) * w, false]);
  }
  b.fillStyle = 'rgba(0, 0, 0, 0.14)';
  b.fillRect(x1 - 4, garageY + 4, x2 - x1 + 14, apronY - garageY);
  b.fillStyle = '#5B6178';
  b.fillRect(x1 - 6, garageY, x2 - x1 + 12, apronY - garageY);
  b.fillStyle = '#6A7190';
  b.fillRect(x1 - 6, garageY, x2 - x1 + 12, 5); // canto del techo
  b.font = '900 10px Nunito, sans-serif';
  b.textAlign = 'center';
  b.textBaseline = 'middle';
  for (const [ga, gz, mine] of garages) {
    const gw = gz - ga;
    b.fillStyle = '#4A5066';                                  // pared entre garajes
    b.fillRect(ga - 1, garageY + 5, 2, apronY - garageY - 5);
    if (gw < 34) continue;                                    // muy angosto: solo techo
    if (mine) { b.fillStyle = '#C81E2B'; b.fillRect(ga + 1, garageY + 5, gw - 2, apronY - garageY - 5); }
    b.fillStyle = '#262A36';                                  // portón abierto
    b.fillRect(ga + 5, apronY - 12, gw - 10, 12);
    b.fillStyle = mine ? '#FFFFFF' : '#8E95AD';               // dintel del portón
    b.fillRect(ga + 5, apronY - 15, gw - 10, 3);
    if (mine && b.measureText('AUTO ROJO').width < gw - 10) {
      b.fillStyle = '#FFFFFF';
      b.fillText('AUTO ROJO', (ga + gz) / 2, garageY + 12);
    }
  }

  // Playón de trabajo y carril, del mismo asfalto que la pista: donde el
  // carril se funde con la recta no queda junta
  b.fillStyle = ASPHALT;
  b.fillRect(x1, apronY, x2 - x1, y1 - apronY + 2);
  // Box del equipo en el playón: del portón rojo hasta el carril, con el
  // surtidor adentro
  b.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  b.lineWidth = 2;
  b.beginPath();
  b.moveTo(PIT.boxX1, apronY); b.lineTo(PIT.boxX1, y1);
  b.moveTo(PIT.boxX2, apronY); b.lineTo(PIT.boxX2, y1);
  b.stroke();
  b.lineJoin = 'round';
  b.lineCap = 'butt';
  b.strokeStyle = ASPHALT;
  b.lineWidth = PIT.halfW * 2;
  strokePath(b, PIT.path);

  // Líneas blancas de los bordes. La de arriba sigue el carril y en las
  // puntas reemplaza al pianito; frente al surtidor se corta (ahí se entra
  // al box). La de abajo es la línea de entrada y de salida: al llegar a la
  // pista se afina en diagonal hasta el borde, como en un circuito real.
  const n1 = PIT.path.findIndex(([x]) => x <= x2 + 0.5);      // fin de la curva de entrada
  const n2 = PIT.path.findIndex(([x]) => x <= x1 + 0.5);      // principio de la de salida
  const up = offsetPitPath(-PIT.halfW + 1.5), down = offsetPitPath(PIT.halfW - 1.5);
  b.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  b.lineWidth = 3;
  strokePath(b, [...up.slice(0, n1 + 1), [PIT.boxX2, y1 + 1.5]]);
  strokePath(b, [[PIT.boxX1, y1 + 1.5], ...up.slice(n2)]);
  // La de abajo: continua donde limita con el pasto; intermitente donde
  // pisa el asfalto de la pista, para que no parezca un borde en el medio
  const last = PIT.path.length - 1;
  const inEnd = down[1], outEnd = down[last - 1];          // donde la curva toca la pista
  const lowLine = [[inEnd[0] + PIT.taper, trackIn + 4], ...down.slice(1, last), [outEnd[0] - PIT.taper, trackIn + 4]];
  b.save();
  b.beginPath(); b.rect(0, 0, W, trackIn); b.clip();
  strokePath(b, lowLine);
  b.restore();
  b.save();
  b.beginPath(); b.rect(0, trackIn, W, H); b.clip();
  b.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  b.lineWidth = 2.5;
  b.setLineDash([10, 9]);
  strokePath(b, lowLine);
  b.restore();

  // Líneas del limitador: donde el carril deja la pista y donde vuelve
  const edgeU = offsetPitPath(-(PIT.halfW - 3)), edgeD = offsetPitPath(PIT.halfW - 3);
  b.lineWidth = 3;
  b.beginPath();
  for (const i of [PIT.iZoneIn, PIT.iZoneOut]) { b.moveTo(...edgeU[i]); b.lineTo(...edgeD[i]); }
  b.stroke();
  b.fillStyle = 'rgba(255, 255, 255, 0.92)';
  b.font = '900 13px Nunito, sans-serif';
  b.textBaseline = 'middle';
  const room = (x2 - x1) / 2 - 30 - 12 - 8; // entre la línea de velocidad y el box
  if (b.measureText('PIT OUT').width <= room) { // en pantallas chicas no entran
    b.textAlign = 'right';
    b.fillText('PIT IN', x2 - 12, PIT.laneY + 1);
    b.textAlign = 'left';
    b.fillText('PIT OUT', x1 + 12, PIT.laneY + 1);
  }

  // Box del surtidor: recuadro amarillo donde se para el auto
  b.strokeStyle = '#FFD23F';
  b.lineWidth = 3;
  b.strokeRect(CX - 30, y1 + 6, 60, y2 - y1 - 12);
  b.beginPath(); // marca de parada adelante (el auto mira a la izquierda)
  b.moveTo(CX - 22, PIT.laneY - 8); b.lineTo(CX - 22, PIT.laneY + 8);
  b.stroke();

  // Muro de boxes entre el carril y la pista (ocupa todo el espacio entre los
  // dos), con alambrado arriba y amortiguadores en las puntas
  const wy = y2 + 1, wh = trackIn - 4 - wy;
  b.fillStyle = 'rgba(0, 0, 0, 0.16)';
  b.fillRect(x1 + 6, wy + 3, x2 - x1 - 8, wh);
  b.fillStyle = '#E3E5EC';
  b.fillRect(x1 + 4, wy, x2 - x1 - 8, wh);
  b.fillStyle = '#B9BDCA';
  b.fillRect(x1 + 4, wy + wh - 3, x2 - x1 - 8, 3);
  b.fillStyle = '#4A5066'; // alambrado sobre el muro
  b.fillRect(x1 + 4, wy + 2, x2 - x1 - 8, 1.5);
  for (const [ex, dir] of [[x1 + 4, 1], [x2 - 4, -1]]) {
    b.save();
    b.beginPath();
    b.rect(dir > 0 ? ex : ex - 18, wy - 1, 18, wh + 2);
    b.clip();
    b.fillStyle = '#FFC61A';
    b.fillRect(dir > 0 ? ex : ex - 18, wy - 1, 18, wh + 2);
    b.strokeStyle = '#1D1F26';
    b.lineWidth = 3;
    for (let k = -2; k < 6; k++) {
      const sx = (dir > 0 ? ex : ex - 18) + k * 6;
      b.beginPath(); b.moveTo(sx, wy + wh + 1); b.lineTo(sx + wh, wy - 1); b.stroke();
    }
    b.restore();
  }

  // Cartel del limitador en la entrada, sobre el pasto
  const sx = edgeU[PIT.iZoneIn][0] + 4, sy = edgeU[PIT.iZoneIn][1] - 18;
  b.fillStyle = 'rgba(0, 0, 0, 0.15)';
  b.beginPath(); b.arc(sx + 2, sy + 2, 11, 0, Math.PI * 2); b.fill();
  b.fillStyle = '#FFFFFF';
  b.beginPath(); b.arc(sx, sy, 11, 0, Math.PI * 2); b.fill();
  b.strokeStyle = '#E8202A';
  b.lineWidth = 3;
  b.beginPath(); b.arc(sx, sy, 9.5, 0, Math.PI * 2); b.stroke();
  b.fillStyle = '#1D1F26';
  b.font = '900 9px Nunito, sans-serif';
  b.textAlign = 'center';
  b.fillText(String(CFG.pits.velocidadMaxKmh), sx, sy + 0.5);

  b.restore();
}

// Subtrazado de rectángulo redondeado centrado en (CX, CY)
function rrSubpath(c, hx, hy, r) {
  if (c.roundRect) c.roundRect(CX - hx, CY - hy, hx * 2, hy * 2, r);
  else c.rect(CX - hx, CY - hy, hx * 2, hy * 2);
}

// Pianito: trazo blanco continuo + trazo coral punteado encima
function drawKerb(c, hx, hy, r) {
  c.lineWidth = 8;
  c.setLineDash([]);
  c.strokeStyle = '#FFFFFF';
  c.beginPath();
  rrSubpath(c, hx, hy, r);
  c.stroke();
  c.strokeStyle = '#F2837B';
  c.setLineDash([16, 16]);
  c.beginPath();
  rrSubpath(c, hx, hy, r);
  c.stroke();
  c.setLineDash([]);
}

const SUN = { x: 85, y: 85, r: 34 };

function drawSun(c, x, y, r) {
  c.strokeStyle = '#FFB703';
  c.lineWidth = 4;
  c.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6));
    c.lineTo(x + Math.cos(a) * (r + 16), y + Math.sin(a) * (r + 16));
    c.stroke();
  }
  c.fillStyle = '#FFD93D';
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#A86E1B';
  c.beginPath();
  c.arc(x - 13, y - 8, 4, 0, Math.PI * 2);
  c.arc(x + 13, y - 8, 4, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#A86E1B';
  c.lineWidth = 3.5;
  c.beginPath();
  c.arc(x, y + 4, 16, 0.25 * Math.PI, 0.75 * Math.PI);
  c.stroke();
}

function drawTree(c, x, y) {
  c.fillStyle = 'rgba(0, 0, 0, 0.10)';
  c.beginPath();
  c.ellipse(x + 3, y + 8, 18, 7, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#A8743F';
  c.fillRect(x - 3, y - 8, 6, 16);
  c.fillStyle = '#5FBC76';
  c.beginPath();
  c.arc(x, y - 22, 17, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#4DAE66';
  c.beginPath();
  c.arc(x - 12, y - 14, 12, 0, Math.PI * 2);
  c.arc(x + 12, y - 14, 12, 0, Math.PI * 2);
  c.fill();
}
