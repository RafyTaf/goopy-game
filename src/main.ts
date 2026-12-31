import './style.css';
import { Game } from './Game';

// Show on-screen touch controls on phones/tablets (iPadOS Safari reports Mac UA, so check maxTouchPoints/coarse pointer).
const isTouch =
  'ontouchstart' in window ||
  navigator.maxTouchPoints > 0 ||
  window.matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('touch-device');
window.addEventListener(
  'touchstart',
  () => document.body.classList.add('touch-device'),
  { once: true, passive: true },
);

// Kill all iOS / iPadOS Safari pinch-zoom and double-tap-to-zoom without delaying pointer inputs
for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick'] as const) {
  document.addEventListener(
    ev,
    (e) => {
      e.preventDefault();
    },
    { passive: false },
  );
}

// Block multi-touch pinch-zoom on the document (single-finger & independent button pointer events stay instant)
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  },
  { passive: false },
);

// Block Safari double-tap-to-zoom on rapid combat button mashing (allow normal click on Restart / Mute)
let lastTouchEndTime = 0;
document.addEventListener(
  'touchend',
  (e) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('#btn-restart, #btn-mute')) return;
    const now = performance.now();
    if (now - lastTouchEndTime <= 320) {
      e.preventDefault();
    }
    lastTouchEndTime = now;
  },
  { passive: false },
);

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const game = new Game(canvas);
(window as unknown as { __goopyGame?: Game }).__goopyGame = game;
const params = new URLSearchParams(window.location.search);
const startWave = Number(params.get('wave'));
if (Number.isInteger(startWave) && startWave >= 2 && startWave <= 20) {
  game.spawnWave(startWave, false);
}
game.start();
