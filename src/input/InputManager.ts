import type { PlayerInputFrame } from '../combat/PlayerController';

export interface InputCallbacks {
  onFirstGesture?: () => void;
  onCanvasTap?: (clientX: number, clientY: number, isTouch: boolean) => void;
}

export class InputManager {
  private keys = new Set<string>();
  private mouseLeftDown = false;
  private mouseRightDown = false;

  private joyX = 0;
  private joyZ = 0;
  private joyPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private joyRadius = 52;

  private touchAttackHeld = false;
  private touchParryHeld = false;

  private attackPressedQueue = false;
  private attackReleasedQueue = false;
  private parryPressedQueue = false;
  private dodgePressedQueue = false;
  private restartPressedQueue = false;
  private lockToggleQueue = false;

  private prevAttackHeld = false;
  private callbacks: InputCallbacks;
  private gestureFired = false;

  private joyKnobEl: HTMLElement | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks = {}) {
    this.callbacks = callbacks;
    this.bindKeyboard();
    this.bindPointerAndMouse(canvas);
    this.bindTouchUI();
  }

  private fireGesture(): void {
    if (!this.gestureFired) {
      this.gestureFired = true;
      this.callbacks.onFirstGesture?.();
    }
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      this.fireGesture();
      const code = e.code;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (e.repeat) return;
      this.keys.add(code);

      if (code === 'KeyJ') {
        this.attackPressedQueue = true;
      } else if (code === 'KeyK' || code === 'Space') {
        this.parryPressedQueue = true;
      } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyL') {
        this.dodgePressedQueue = true;
      } else if (code === 'KeyR') {
        this.restartPressedQueue = true;
      } else if (code === 'KeyQ' || code === 'Tab') {
        this.lockToggleQueue = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      this.keys.delete(code);
      if (code === 'KeyJ') {
        this.attackReleasedQueue = true;
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      this.touchAttackHeld = false;
      this.touchParryHeld = false;
      this.joyX = 0;
      this.joyZ = 0;
    });
  }

  private bindPointerAndMouse(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Unified low-latency pointerdown on canvas:
    // - Touch tap on canvas: raycast lock-on (tap enemy to lock, tap again or ground to release)
    // - Mouse left click: punch + if clicking directly on enemy, also locks on!
    // - Mouse right click: parry/block
    // - Mouse middle click: toggle lock-on
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        this.fireGesture();
        if (e.pointerType === 'touch') {
          e.preventDefault();
          this.callbacks.onCanvasTap?.(e.clientX, e.clientY, true);
          return;
        }
        if (e.button === 0) {
          this.mouseLeftDown = true;
          this.attackPressedQueue = true;
          this.callbacks.onCanvasTap?.(e.clientX, e.clientY, false);
        } else if (e.button === 2) {
          this.mouseRightDown = true;
          this.parryPressedQueue = true;
        } else if (e.button === 1) {
          e.preventDefault();
          this.lockToggleQueue = true;
        }
      },
      { passive: false },
    );

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      if (e.button === 0) {
        if (this.mouseLeftDown) this.attackReleasedQueue = true;
        this.mouseLeftDown = false;
      } else if (e.button === 2) {
        this.mouseRightDown = false;
      }
    });
  }

  private bindTouchUI(): void {
    const joyBase = document.getElementById('joy-base');
    this.joyKnobEl = document.getElementById('joy-knob');

    if (joyBase) {
      joyBase.addEventListener(
        'pointerdown',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.fireGesture();
          if (this.joyPointerId !== null) return;
          this.joyPointerId = e.pointerId;
          joyBase.setPointerCapture(e.pointerId);
          const rect = joyBase.getBoundingClientRect();
          this.joyCenterX = rect.left + rect.width / 2;
          this.joyCenterY = rect.top + rect.height / 2;
          this.joyRadius = rect.width * 0.42;
          this.updateJoyFromPoint(e.clientX, e.clientY);
        },
        { passive: false },
      );

      joyBase.addEventListener(
        'pointermove',
        (e) => {
          if (e.pointerId !== this.joyPointerId) return;
          e.preventDefault();
          this.updateJoyFromPoint(e.clientX, e.clientY);
        },
        { passive: false },
      );

      const endJoy = (e: PointerEvent) => {
        if (e.pointerId !== this.joyPointerId) return;
        this.joyPointerId = null;
        this.joyX = 0;
        this.joyZ = 0;
        if (this.joyKnobEl) {
          this.joyKnobEl.style.transform = 'translate(-50%, -50%)';
        }
      };
      joyBase.addEventListener('pointerup', endJoy);
      joyBase.addEventListener('pointercancel', endJoy);
    }

    const bindBtn = (id: string, onDown: () => void, onUp: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener(
        'pointerdown',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.fireGesture();
          el.classList.add('active');
          onDown();
        },
        { passive: false },
      );
      const release = (e: PointerEvent) => {
        e.preventDefault();
        el.classList.remove('active');
        onUp();
      };
      el.addEventListener('pointerup', release, { passive: false });
      el.addEventListener('pointercancel', release, { passive: false });
      el.addEventListener('pointerleave', (e) => {
        if (el.classList.contains('active') && e.buttons === 0) {
          el.classList.remove('active');
          onUp();
        }
      });
    };

    bindBtn(
      'btn-attack',
      () => {
        this.touchAttackHeld = true;
        this.attackPressedQueue = true;
      },
      () => {
        if (this.touchAttackHeld) this.attackReleasedQueue = true;
        this.touchAttackHeld = false;
      },
    );

    bindBtn(
      'btn-parry',
      () => {
        this.touchParryHeld = true;
        this.parryPressedQueue = true;
      },
      () => {
        this.touchParryHeld = false;
      },
    );

    bindBtn(
      'btn-dodge',
      () => {
        this.dodgePressedQueue = true;
      },
      () => {},
    );
  }

  private updateJoyFromPoint(clientX: number, clientY: number): void {
    const dx = clientX - this.joyCenterX;
    const dy = clientY - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.joyRadius);
    const angle = Math.atan2(dy, dx);

    const nx = dist > 6 ? (Math.cos(angle) * clamped) / this.joyRadius : 0;
    const nz = dist > 6 ? (Math.sin(angle) * clamped) / this.joyRadius : 0;
    this.joyX = nx;
    this.joyZ = nz;

    if (this.joyKnobEl) {
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;
      this.joyKnobEl.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    }
  }

  public consumeRestart(): boolean {
    const r = this.restartPressedQueue;
    this.restartPressedQueue = false;
    return r;
  }

  public consumeLockToggle(): boolean {
    const l = this.lockToggleQueue;
    this.lockToggleQueue = false;
    return l;
  }

  public sampleFrame(): PlayerInputFrame {
    let moveX = this.joyX;
    let moveZ = this.joyZ;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const attackHeld = this.keys.has('KeyJ') || this.mouseLeftDown || this.touchAttackHeld;
    const parryHeld = this.keys.has('KeyK') || this.keys.has('Space') || this.mouseRightDown || this.touchParryHeld;

    const frame: PlayerInputFrame = {
      moveX,
      moveZ,
      attackJustPressed: this.attackPressedQueue,
      attackHeld,
      attackJustReleased: this.attackReleasedQueue || (this.prevAttackHeld && !attackHeld),
      parryJustPressed: this.parryPressedQueue,
      parryHeld,
      dodgeJustPressed: this.dodgePressedQueue,
    };

    this.attackPressedQueue = false;
    this.attackReleasedQueue = false;
    this.parryPressedQueue = false;
    this.dodgePressedQueue = false;
    this.prevAttackHeld = attackHeld;

    return frame;
  }
}
