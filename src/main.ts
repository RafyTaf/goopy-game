import './style.css';
import { Game } from './Game';

// Show on-screen touch controls on phones/tablets.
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

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const game = new Game(canvas);
game.start();
