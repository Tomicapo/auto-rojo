# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Correr el juego

Abrir `index.html` directamente en el browser (`file://`). No hay servidor, no hay build step, no hay dependencias.

Para validar sintaxis JS: `node --check js/<archivo>.js` (hay Node vía nvm). Para ver el juego sin abrir una ventana: `google-chrome --headless=new --screenshot=<png> --window-size=1200,700 file://<ruta>/index.html`.

`archivo/plan.html` es el asistente de planificación de la primera etapa; ya cumplió su función y no forma parte del juego.

## Arquitectura

Scripts clásicos sin bundler, framework ni build step. **No hay ES modules** (`import/export` está bloqueado por CORS en `file://`): todos los archivos comparten el scope global, incluso los `let`/`const` top-level. Las referencias entre archivos se resuelven en runtime (cuando ya cargó todo), así que el orden de los `<script>` en `index.html` solo importa para el código top-level.

**Regla:** no declarar el mismo nombre top-level en dos archivos — es SyntaxError al cargar la página.

### Archivos (en orden de carga)

| Archivo | Responsabilidad |
|---|---|
| `js/config.js` | Valores editables (`window.GAME_CONFIG`) — el único que toca el usuario |
| `js/utils.js` | Constantes de conversión + helpers puros (`mulberry32`, `roundRect`) |
| `js/config-loader.js` | `DEFAULT_CFG` (respaldo), merge y hot-reload de config.js |
| `js/state.js` | **Todo el estado mutable compartido** (`car`, `fuel`, `gear`, `settings`…) + persistencia |
| `js/audio.js` | WebAudio sintetizado + voz (`speak()`) |
| `js/track.js` | Geometría de pista/pits (`layout()`, `onRoad()`) y pintado del fondo estático |
| `js/render.js` | Canvas visible (`canvas`/`ctx`): auto (o F1), luces, surtidor, nubes, huellas de derrape y chispas |
| `js/hud.js` | Tablero (cluster estilo Ford Focus III: relojes SVG, testigos, pantalla) y diálogo de configuración |
| `js/input.js` | Teclado (`keys`, `releaseKeys()`) |
| `js/game.js` | Física (`update()`), vueltas, arranque (`start()`) y loop |

El estado compartido vive en `state.js`; los demás archivos lo leen y asignan directo. Si algo nuevo necesita estado propio que toquen varios módulos, va ahí.

### Hot-reload de config

`config-loader.js` reinyecta `js/config.js` como `<script>` cada 2 segundos (via `setInterval`). Si el archivo cambió, aplica los nuevos valores sin recargar la página. Si hay un error de sintaxis, conserva la config anterior y muestra un aviso.

**Por qué `window.GAME_CONFIG` y no `fetch`:** `fetch` de archivos locales está bloqueado en `file://`, así que la config se expone como global vía `<script>`. `DEFAULT_CFG` en `config-loader.js` es el respaldo si `config.js` falta o está roto: **mantenerlo igual a `config.js`** cuando se ajusta un valor que quedó bien.

### Tres canvas

- **`bg` (offscreen):** el fondo estático (pasto, asfalto, pianitos, calle de pits, árboles, sol, flores). Se repinta solo en `layout()` — cuando la ventana cambia de tamaño. El mismo PRNG con seed fija (`mulberry32(42)`) garantiza que el paisaje sea idéntico en cada repintada.
- **`marks` (offscreen):** las huellas de derrape, en capa aparte para poder desvanecerlas con `destination-out` sin tocar el fondo. Se dibuja entre `bg` y el auto.
- **`#game` (canvas visible):** se limpia y redibuja cada frame con `ctx.drawImage(bg, 0, 0)` + guiño del sol + huellas + surtidor + auto + nubes + HUD. El guiño (`drawSunWink()`, render.js) tapa el ojo derecho del sol pintado en `bg` y lo redibuja cerrado cada 10 a 30 segundos al azar; el sol vive en `SUN` (track.js), que comparten los dos.

### Chispas

`updateSparks()` (render.js) tira chispas desde las ruedas de atrás cuando el deslizamiento del eje trasero (`slipLat`) supera `CFG.chispas.umbralSlipPxF`, solo sobre el asfalto. El umbral es más alto que el de las huellas a propósito: en modo firme las curvas rápidas llegan a ~0,66 y no deben echar chispas; el freno de mano y el modo derrape pasan de 0,9. Cada chispa nace con parte de la velocidad del auto más un desvío al azar, frena y pasa de amarillo a naranja; se dibuja después del auto.

### Huellas de derrape

`updateSkidMarks()` (render.js) pinta un segmento por rueda trasera cuando el deslizamiento lateral del frame (`slipLat`, que asigna `update()`) supera `CFG.huellas.umbralSlipPxF`: goma negra sobre el asfalto, tierra sobre el pasto. En modo firme el agarre mata el lateral rápido y solo marca en curvas rápidas; en modo derrape marca siempre. La capa se desvanece de a poco (`desvanecerCadaSeg` / `desvanecerCantidad`) y se borra entera en cada `layout()`.

### Voz

`speak()` (audio.js) usa `speechSynthesis` del browser: sin archivos, anda en `file://` y sin internet. Elige la voz castellana disponible más cercana a es-AR y respeta el volumen de efectos. Se apaga con el toggle **Voz** de configuración (`settings.voz`). Avisa tanque lleno, reserva y fin de nafta.

### Física (`update(dt)`)

`dt` está normalizado a 60 FPS (`Math.min((ms / (1000/60)), 3)`). La velocidad se descompone en componente **forward** (`fSpd`) y **lateral** (`lat`); el agarre lateral elimina el lateral cada frame. La pista es un rectángulo redondeado (SDF: `insideRR`); la función `onRoad` cubre también la calle de pits (ver "Calle de pits").

**Ojo con la recomposición:** al final de `update()` la velocidad se rearma con el rumbo **anterior** al giro (`cos`/`sin`, no el `car.h` recién actualizado). Eso es lo que hace que exista el deslizamiento lateral: la velocidad conserva su dirección en el mundo y el rumbo nuevo recién se nota en la descomposición del próximo frame. Si se recompone con el rumbo ya girado, el vector velocidad rota rígido con el auto, `lat` queda siempre en 0 y desaparecen el derrape y las huellas.

**Agarre por eje y giro propio (`car.w`):** el agarre lateral se aplica por separado al eje de adelante y al de atrás (a `CAR_H * 0.3` del centro). La diferencia entre lo que deslizan los dos ejes hace girar al auto sobre sí mismo (`car.w`, rad/frame), que llega con inercia (`CFG.fisica.respuestaGiro`) y se suma a `car.h` al final del frame, igual que el volante. La goma tiene un tope por frame (`agarreMaxPxF2`): con el auto cruzado no lo planta en seco, sigue de largo derrapando; sin ese tope, cada derrape largo terminaba con el auto casi quieto. Con el mismo agarre en los dos ejes (manejo normal, modo derrape, pasto) `car.w` no nace, el tope no se alcanza y la cuenta es idéntica a un solo agarre lateral (medido: mismos números con y sin tope).

El **freno de mano** (`keys.hand`, barra espaciadora) tiene tres efectos, todos en `CFG.frenoMano`:

- multiplica por `factorAgarre` **solo el agarre de atrás** (y su tope): la trompa sigue agarrada y la cola se suelta;
- doblando, empuja la cola hacia afuera con `empujeCola`, proporcional a la velocidad. El sentido sale de la flecha o, con la asistencia, de la curva de la pista (siempre a la derecha);
- le saca fuerza al volante (`factorVolante`), también al de la asistencia, para que no pueda enderezar el auto en el acto.

Frena poco (`frenadoPxF`). **Por qué el empujón y el volante flojo:** con solo menos agarre atrás, el volante (que gira el auto directo, sin pasar por la goma) y la asistencia enderezaban todo y el derrape no pasaba de 11-17°; se sentía como un freno y nada más. Medido con la asistencia, entrando a la curva a ~170 km/h: 1/3 s de freno de mano abre la cola 27°, 1/2 s 43°, 3/4 s 74° y desde 1 s hace trompo; sin trompo pierde 9-30 % de velocidad. Manual con volante a fondo es más brusco (a 130 km/h, 1/3 s da 30° y 3/4 s trompo). Las huellas y las chispas (`slipLat`) son el deslizamiento del eje de atrás. Detenido, deja la caja en `P` al instante.

### Asistencia al manejo

Para chicos que todavía no doblan (switch **Asistencia al manejo** de configuración o tecla A con `toggleAssist()` en game.js, `settings.asistencia`): alcanza con el acelerador. `assistSteer()` (game.js) gira solo cuando no se toca ninguna flecha y el auto va hacia adelante: las flechas siempre tienen prioridad (override) y marcha atrás no hay volante automático. Apunta a un punto de la **línea de carrera** (`raceNearest()` en track.js, sentido horario como el conteo de vueltas) `CFG.asistencia.anticipacionPx` más adelante y gira proporcional al ángulo que falta. Si el auto está fuera de la pista o mirando al revés, vuelve solo.

**Línea de carrera (`computeRaceLine()`, `RACE_RX/RY/R`):** como la de un piloto de F1, pegada al borde de afuera en las rectas y, en las curvas, el arco más abierto que entra en la pista a `margenLineaPx` de los dos bordes (entra por afuera, pasa cerca del vértice de adentro, sale por afuera). Es otro rectángulo redondeado; el radio se busca en cada `layout()` desde `min(RACE_RX, RACE_RY)` para abajo. En pantallas apaisadas los extremos quedan semicírculos de 2,3 a 2,6 veces el radio de la central, y la curva se toma 25-60 % más rápido. Ese semicírculo, con el radio ya al tope, se corre hacia adentro hasta quedar a `margenLineaPx` de las esquinas de adentro: como el lado interior del extremo es una recta, esas dos esquinas son los vértices (doble vértice), y en el medio de la curva la línea queda más afuera. Tocar la cuerda en el medio pediría un arco más cerrado y más lento. Con margen 22 el auto llegaba a pisar el pianito a 200-320 km/h; con 30 queda entero adentro y pierde 1-2 km/h. La línea central (`centerlineNearest()`) sigue sirviendo para el contramano.

Con la asistencia puesta la física ignora el modo derrape, pero no el freno de mano: derrapa y hace trompo como sin asistencia (números arriba). Al soltarlo la asistencia lo endereza y vuelve a la línea; si se lo deja apretado toda la vuelta, el auto termina dando vueltas en el pasto hasta que se suelta. Un derrape puede meterlo en la calle de pits: ahí la parada lo retiene en el box hasta soltar y volver a apretar el acelerador, como siempre. La nafta se gasta igual que sin asistencia: para cargar está la parada en pits (abajo). La velocidad máxima sigue al slider, pero `assistSpeedLimit()` frena antes de cada curva para entrar a la velocidad que la curva aguanta (`v² = agarreCurvaPxF2 · RACE_R`, mirando hacia adelante la distancia de frenado desde la velocidad actual). Sin ese frenado, medido con simulación, el seguimiento aguanta ~100 km/h y a 180 se sale; con él no se sale a ninguna velocidad del slider.

**Parada en pits (`assistPit`, `updateAssistPit()`):** si con la asistencia puesta se toca ➡️ (hacia adentro) en la zona de entrada, o si el auto ya está adentro de los pits, la asistencia sigue la polilínea de pits (`pitNearest()`/`pitPointAt()`): llega a la línea del limitador ya en la máxima de pits, frena hasta quedar quieto en el box (`'in'` → `'stop'`) y lo **retiene** ahí. Sale (`'out'`) recién cuando se suelta y se vuelve a apretar el acelerador, así un chico que nunca lo suelta no se va antes de cargar; para cargar hay que apagar el motor, como siempre. Al volver a la pista se desengancha sola. Un toque de ⬅️ antes de la línea del limitador cancela la parada. Las flechas siguen mandando en todo momento. Alcanza con un toque porque el auto viene por la línea de carrera, del lado de afuera: la asistencia es la que cruza la pista hasta la entrada.

### Tablero (cluster Ford Focus III)

Replica el cluster del Focus III SE Plus: tacómetro y velocímetro grandes, nafta y temperatura chicos a los costados, pantalla "4,2 pulgadas" en el medio con la tira P R N D, el número de marcha, la velocidad digital y los odómetros. Todo en DOM; los relojes son SVG que arma `buildDial()` (hud.js) en runtime: cara, aro ice blue, marcas, zona roja, aguja. La aguja es un `<g>` que se rota cada frame con suavizado (`CFG.tablero.suavizadoAguja`).

- **Velocímetro dinámico:** su escala sigue a `settings.maxSpeed` (slider de 60 a 320). Las marcas van cada 10, 20 o 40 km/h según el tope, para que los números no se encimen, y el tope se redondea a esa marca. `buildSpeedo()` se llama en `start()` y en cada movimiento del slider.
- **Tacómetro:** `rpm` (state.js) es simulado en `update()` con la misma caja de 4 marchas del sonido: ralentí parado, dentro de cada marcha sube de `rpmCambioMin` a `rpmCambioMax` con `autoGear().frac`, y cae al cambiar. Motor apagado → 0.
- **Temperatura:** `engineTemp` sube a la mitad del reloj en `tempCalienteSeg` con el motor prendido y baja en `tempEnfriaSeg` apagado. Manejando por el pasto con el motor prendido sube de la mitad a la zona roja (`tempRojaDesde`, la misma del reloj) en `tempPastoSeg`; en el asfalto lo que pasó la mitad baja solo en `tempBajaPistaSeg`. Al llegar a rojo, `overheat()` (game.js) apaga el motor y la aguja vuelve a la mitad en `enfriadoRecalentadoSeg` (`overheatT` en state.js); mientras tanto la llave solo hace girar el burro. No rearranca solo: la voz avisa que ya se enfrió y lo prende el jugador.
- **Guiños:** `Q`/`E` (`setTurnSignal()` en game.js; la misma tecla apaga). Se apagan solos al soltar la dirección después de haber doblado hacia ese lado (`turnSteered`). El relé hace clic-clac (`relayClick()`) en cada cambio de fase (`guinoMs`); la fase vive en `blinkOn` (state.js) y la comparten los testigos, el botón de balizas y las luces naranjas del auto (render.js).
- **Balizas:** tecla H o el botón del triángulo rojo (`#hazard-btn`, `toggleHazard()`): las dos flechas juntas, por encima del guiño que hubiera.
- **Barrido de agujas:** `toggleEngine()` (game.js; lo usan el botón ENGINE START y la tecla M) pone `sweepStart = t` al encender; durante `barridoSeg` las cuatro agujas van al tope y vuelven, con todos los testigos prendidos.
- **Modo S:** tecla S (`toggleSport()`), `sport` en state.js. La caja muestra `S` en vez de `D`, el auto acelera por `CFG.caja.sportFactorAceleracion` y el tacómetro estira cada marcha entre `rpmSportMin` y `rpmSportMax` (casi zona roja). El motor suena más agudo (`motorExtraSport`).
- **Botón ENGINE START:** `#ignition` (`.engine-btn`), rojo redondo con LED verde abajo cuando el motor anda. Llama a `toggleEngine()`.
- **Testigos:** pictogramas ISO como los del Focus III, en SVG inline en `index.html` (`fill`/`stroke` en `currentColor`, el color lo pone la clase `.lamp--green/amber/red/blue`). Izquierda: reserva, freno de mano `(P)`, motor y asistencia al manejo (volante entre líneas de carril, verde); derecha: posición, bajas, altas (azul) y batería; arriba de cada reloj, las flechas de giro. Motor y batería se prenden con el motor apagado, como un contacto sin arrancar; el de posición queda prendido también con bajas y altas. Apagados quedan desaturados y casi transparentes (`.lamp`), prendidos con halo (`.lamp.on`).
- **Luces:** `lights` (state.js) va de 0 a 3: apagadas, posición, bajas, altas. La `L` cicla en ese orden. En el auto (render.js), posición prende los faros tenues y las luces traseras; bajas suma el cono corto y altas uno más largo y ancho.

`CFG.pista.margenInferiorPx` reserva el lugar del cluster abajo de la pista; si el tablero cambia de alto, ajustar ahí.

### Nafta y fin de partida

El surtidor carga solo con el auto detenido al lado y **el motor apagado por el jugador** (`refueling` en `update()`), y nunca después de `gameOver`, aunque la nafta se haya acabado al lado del surtidor.


Al entrar en reserva (`CFG.nafta.reservaPorciento`) la voz avisa una vez (`reserveWarned`). Al llegar a cero, `endGame()` (game.js) apaga el motor, lo deja muerto (`gameOver`; la llave solo hace girar el burro, `crankSound()`), muestra el cartel `#game-over` y **guarda la partida nueva** en `ar-progress` (medio tanque `CFG.nafta.tanqueAlReiniciar`, parcial en cero, total conservado). `start()` también corrige un guardado viejo con nafta en cero. `saveProgress()` no escribe más después de eso, así el F5 arranca de cero. No hay botón de reinicio a propósito: recargar la página es el "volver a empezar".

### Persistencia

`localStorage`:
- `ar-settings` → `{ maxSpeed, drift, volMotor, volFx, voz, asistencia }` (preferencias del jugador)
- `ar-progress` → `{ total, trip, fuel }` (odómetros y nafta, guardado cada 3 s y en `beforeunload`)

### Audio

100% sintetizado vía **WebAudio API** — ningún archivo de audio. El contexto se inicializa en el primer keydown (requisito de browsers). El motor es un oscilador sawtooth con filter lowpass; simula caja automática de 4 marchas dividiendo el rango de velocidad en bandas (`autoGear()` en utils.js, la misma que usa el indicador de marcha del tablero: `gearNum` en state.js, 1–4 en D y 0 en P/R/N). El encendido (`ignitionSound()`) y el burro sin nafta (`crankSound()`) son del motor: siguen al volumen del motor (`volMotor`), no al de efectos.

### Contramano

`update()` marca `wrongWay` cuando la trompa apunta a más de 120° del sentido de carrera (tangente de `centerlineNearest()`) y el auto se mueve sobre el asfalto. Se mide por la trompa y no por el movimiento, así retroceder para destrabarse no lo dispara. Tiene histéresis (`wrongWayT`, `CFG.contramano.segundosParaAvisar`) para aparecer y apagarse sin parpadear en cada volantazo. El cartel `#wrong-way` titila por CSS.

### Fórmula 1

Con `settings.maxSpeed` por encima de `CFG.auto.formula1SiMaxSuperaKmh` (275), `drawCar()` dibuja `img/f1.svg` en lugar de `img/auto.svg`: colores del Alpine de Colapinto, sin logos ni marcas. Mismo tamaño y mismas luces que el auto rojo.

### Geometría de la pista

### Calle de pits

Como la de un circuito real, todo en `paintPits()` (track.js): carril recto paralelo a la recta de abajo, muro de boxes entre el carril y la pista, curvas en S de entrada (derecha, porque la carrera va hacia la izquierda) y de salida que nacen y mueren sobre el asfalto de la pista, playón de trabajo y fila de garajes del lado de adentro, garaje del equipo (rojo, "AUTO ROJO") del ancho justo de su box (`PIT.boxX1/boxX2`) con el surtidor adentro y el recuadro amarillo donde para el auto en el carril; los demás garajes, neutros, se reparten a los costados.

- **Una sola forma para dibujo y física:** `pitLanePath()` arma la polilínea central del carril (curvas Bézier muestreadas) y `onPitLane()` mide la distancia a esa polilínea. Lo que se ve como asfalto es asfalto; el muro y los garajes son pasto para la física.
- **Mismo asfalto que la pista (`ASPHALT`):** donde el carril se funde con la recta no queda junta. El borde de arriba tapa el pianito en esas puntas.
- **La recta interna se reparte** entre el carril (`largoMaxMedioCarrilPx`), la curva (`PIT.curve`) y el tramo donde la línea blanca de abajo se afina hasta el borde (`PIT.taper`), para que nada se meta en las curvas de la pista. En pantallas chicas el carril queda corto y los textos PIT IN/OUT no se pintan.
- **Líneas:** el borde de arriba es continuo. El de abajo es continuo donde limita con el pasto e intermitente donde pisa el asfalto de la pista (se recorta con `clip` en `trackIn`), para que no parezca un borde en el medio de la pista.
- **Limitador (`CFG.pits.velocidadMaxKmh`):** `inPitZone()` es el carril fuera del asfalto de la pista (`PIT.iZoneIn`…`iZoneOut`, donde van las líneas transversales y el cartel) más el playón. Ahí `update()` corta la velocidad en seco, antes y después de mover el auto, así ningún frame dentro de los pits pasa de la máxima, con o sin asistencia.
- La recta de los pits no cuenta vueltas: `checkLap()` mira solo la recta de abajo de la pista.

`layout()` recalcula todas las dimensiones al resize. Las variables globales `OUTER_RX/RY`, `INNER_RX/RY`, `CORNER_R`, `CORNER_R_IN` y el objeto `PIT` se derivan de `CFG.pista` y `CFG.pits`. Cualquier cambio de geometría en config.js dispara `layout()` desde el hot-reload.

**El auto se reubica relativo a la pista:** antes de recalcular, `trackCoords()` describe su posición con la geometría vieja (tramo de la línea central, avance en ese tramo y distancia lateral proporcional al ancho de la pista; en el carril de pits y el playón, en px desde el box, porque sus anchos no dependen de la pantalla) y `trackPoint()` lo vuelve a píxeles con la nueva. Rumbo y velocidad no se tocan: cae en el mismo tramo con la misma tangente, del mismo lado de `CX` y `CY` (el conteo de vueltas no se entera), y un auto parado en el surtidor sigue ahí. Sin esto, el auto quedaba en los mismos píxeles de pantalla y caía en cualquier lado. Las chispas se borran, igual que las huellas.

## Editar la config

Modificar `js/config.js` y guardar — el juego lo toma en ~2 segundos sin recargar. Las unidades están documentadas en el comentario al tope de ese archivo (`Px`, `PxF`, `Kmh`).
