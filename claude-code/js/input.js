'use strict';

// Teclado: flechas, freno de mano, bocina, luces y motor.

const keys = { up: false, down: false, left: false, right: false, hand: false, horn: false };
const KEYMAP = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  ' ': 'hand', b: 'horn', B: 'horn',
};

window.addEventListener('keydown', (e) => {
  if (settingsDialog.open) return;
  initAudio();
  if (e.key in KEYMAP) {
    e.preventDefault();
    const k = KEYMAP[e.key];
    if (k === 'horn' && !keys.horn) startHorn();
    if (k === 'down' && !keys.down) {
      const spd = car.vx * Math.cos(car.h) + car.vy * Math.sin(car.h);
      brakingDown = spd > 0.01;
    }
    if (k === 'up' && !keys.up) {
      const spd = car.vx * Math.cos(car.h) + car.vy * Math.sin(car.h);
      brakingUp = spd < -0.01;
    }
    keys[k] = true;
  } else if (e.key === 'l' || e.key === 'L') {
    lightsOn = !lightsOn;
    clickSound();
  } else if (e.key === 'm' || e.key === 'M') {
    engineOn = !engineOn;
    ignitionBtn.classList.toggle('on', engineOn);
    if (engineOn) ignitionSound();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key in KEYMAP) {
    const k = KEYMAP[e.key];
    if (k === 'horn') stopHorn();
    if (k === 'down') brakingDown = false;
    if (k === 'up')   brakingUp   = false;
    keys[k] = false;
  }
});

function releaseKeys() {
  Object.keys(keys).forEach((k) => { keys[k] = false; });
  stopHorn();
}
window.addEventListener('blur', releaseKeys);
