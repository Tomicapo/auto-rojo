# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Correr el juego

Abrir `index.html` directamente en el browser (`file://`). No hay servidor, no hay build step, no hay dependencias. `server.js` existe pero no es necesario — de hecho esta máquina no tiene Node instalado (tampoco hay forma de hacer `node --check`; para validar sintaxis JS usar otros medios).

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
| `js/audio.js` | WebAudio sintetizado |
| `js/track.js` | Geometría de pista/pits (`layout()`, `onRoad()`) y pintado del fondo estático |
| `js/render.js` | Canvas visible (`canvas`/`ctx`): auto, surtidor, nubes |
| `js/hud.js` | Tablero DOM y diálogo de configuración |
| `js/input.js` | Teclado (`keys`, `releaseKeys()`) |
| `js/game.js` | Física (`update()`), vueltas, arranque (`start()`) y loop |

El estado compartido vive en `state.js`; los demás archivos lo leen y asignan directo. Si algo nuevo necesita estado propio que toquen varios módulos, va ahí.

### Hot-reload de config

`config-loader.js` reinyecta `js/config.js` como `<script>` cada 2 segundos (via `setInterval`). Si el archivo cambió, aplica los nuevos valores sin recargar la página. Si hay un error de sintaxis, conserva la config anterior y muestra un aviso.

**Por qué `window.GAME_CONFIG` y no `fetch`:** `fetch` de archivos locales está bloqueado en `file://`, así que la config se expone como global vía `<script>`. `DEFAULT_CFG` en `config-loader.js` es el respaldo si `config.js` falta o está roto.

### Dos canvas

- **`bg` (offscreen canvas):** el fondo estático (pasto, asfalto, pianitos, árboles, sol, flores). Se repinta solo en `layout()` — cuando la ventana cambia de tamaño. El mismo PRNG con seed fija (`mulberry32(42)`) garantiza que el paisaje sea idéntico en cada repintada.
- **`#game` (canvas visible):** se limpia y redibuja cada frame con `ctx.drawImage(bg, 0, 0)` + surtidor + auto + nubes + HUD.

### Física (`update(dt)`)

`dt` está normalizado a 60 FPS (`Math.min((ms / (1000/60)), 3)`). La velocidad se descompone en componente **forward** (`fSpd`) y **lateral** (`lat`); el agarre lateral elimina el lateral cada frame. La pista es un rectángulo redondeado (SDF: `insideRR`); la función `onRoad` cubre también el carril de pits y sus ramas diagonales.

### Persistencia

`localStorage`:
- `ar-settings` → `{ maxSpeed, drift, volMotor, volFx }` (preferencias del jugador)
- `ar-progress` → `{ total, trip, fuel }` (odómetros y nafta, guardado cada 3 s y en `beforeunload`)

### Audio

100% sintetizado vía **WebAudio API** — ningún archivo de audio. El contexto se inicializa en el primer keydown (requisito de browsers). El motor es un oscilador sawtooth con filter lowpass; simula caja automática de 4 marchas dividiendo el rango de velocidad en bandas.

### Geometría de la pista

`layout()` recalcula todas las dimensiones al resize. Las variables globales `OUTER_RX/RY`, `INNER_RX/RY`, `CORNER_R`, `CORNER_R_IN` y el objeto `PIT` se derivan de `CFG.pista` y `CFG.pits`. Cualquier cambio de geometría en config.js dispara `layout()` desde el hot-reload.

## Editar la config

Modificar `js/config.js` y guardar — el juego lo toma en ~2 segundos sin recargar. Las unidades están documentadas en el comentario al tope de ese archivo (`Px`, `PxF`, `Kmh`).
