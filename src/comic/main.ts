import './comic.css';
import { MotionComicPlayer } from './MotionComicPlayer';
import { OPENING_SCENE } from './openingScene';

const root = document.getElementById('comic-root');
if (root) {
  new MotionComicPlayer(root, OPENING_SCENE);
}
