export type TransitionKind =
  | 'fade'
  | 'slide-left'
  | 'slide-right'
  | 'slam'
  | 'slash'
  | 'zoom-cut';

export type FxPreset =
  | 'space-dust'
  | 'chamber-mist'
  | 'pod-bubbles'
  | 'red-alert'
  | 'reactor-burst'
  | 'aftermath-embers'
  | 'tithe-charge'
  | 'fist-sparks'
  | 'title-card';

export interface MotionTransform {
  x: number; // % of panel width
  y: number; // % of panel height
  scale: number;
  rot?: number; // degrees
}

export interface ComicPanelDef {
  id: string;
  image: string;
  /** CSS clip-path or rect bounds in % of stage (default full-bleed comic frame) */
  rect?: { left: number; top: number; width: number; height: number; skewX?: number; clipPath?: string };
  /** Delay within beat (seconds) before this panel slams in */
  enterAt?: number;
  enterKind?: TransitionKind;
  enterDuration?: number;
  from: MotionTransform;
  to: MotionTransform;
  /** Optional subtle foreground glass/glow tint */
  tint?: string;
}

export interface ComicSfxCallout {
  text: string;
  at: number; // seconds into beat
  duration: number;
  x: number; // % from left
  y: number; // % from top
  rot: number; // degrees
  color: string;
  accent: string;
  size?: 'md' | 'lg' | 'xl';
}

export interface ComicAudioCue {
  src: string;
  at: number; // seconds into beat (or scene for music)
  volume: number;
  fadeOutAt?: number;
  fadeOutDuration?: number;
  loop?: boolean;
}

export interface ImpactFlash {
  at: number; // seconds into beat
  duration: number; // seconds (e.g. 0.14)
  kind: 'white' | 'red' | 'trigger-invert' | 'magenta';
  shake?: number; // trauma 0..1
}

export interface ComicBeat {
  id: string;
  label: string;
  duration: number; // seconds
  fx: FxPreset;
  speedLines?: number; // 0..1 intensity
  redStrobe?: number; // 0..1 intensity
  panels: ComicPanelDef[];
  callouts?: ComicSfxCallout[];
  flashes?: ImpactFlash[];
  audio?: ComicAudioCue[];
  isEndCard?: boolean;
}

export interface ComicScene {
  id: string;
  title: string;
  subtitle: string;
  music: { src: string; volume: number };
  beats: ComicBeat[];
}
