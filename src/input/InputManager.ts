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
  /** Mouse/pen pointer currently driving the stick (touch uses joyTouchId). */
  private joyPointerId: number | null = null;
  /** Touch.identifier of the finger driving the stick. */
  private joyTouchId: number | null = null;
  private joyBaseEl: HTMLElement | null = null;
  /** Touch identifiers currently on screen, tracked from touch events (no allocation after startup). */
  private readonly activeTouches = new Set<number>();
  private lastTouchEventAt = 0;
  private attackPointerId: number | null = null;
  private attackTouchId: number | null = null;
  private parryPointerId: number | null = null;
  private parryTouchId: number | null = null;
  private dodgePointerId: number | null = null;
  private dodgeTouchId: number | null = null;
  private inputLocked = false;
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
    this.bindGlobalResets();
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
    this.joyBaseEl = joyBase;
    this.joyKnobEl = document.getElementById('joy-knob');

    if (joyBase) {
      // Touch: driven by Touch events and tracked by Touch.identifier, so the release is
      // seen on window even if it lands outside the stick or pointer capture is lost.
      joyBase.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          this.fireGesture();
          if (this.inputLocked) return;
          // A stale stick whose finger is gone must not block a fresh touch.
          if (this.joyTouchId !== null && !this.activeTouches.has(this.joyTouchId)) this.releaseJoy();
          if (this.joyTouchId !== null || this.joyPointerId !== null) return;
          const t = e.changedTouches[0];
          if (!t) return;
          this.joyTouchId = t.identifier;
          this.activeTouches.add(t.identifier);
          const rect = joyBase.getBoundingClientRect();
          this.joyCenterX = rect.left + rect.width / 2;
          this.joyCenterY = rect.top + rect.height / 2;
          this.joyRadius = rect.width * 0.42;
          this.updateJoyFromPoint(t.clientX, t.clientY);
        },
        { passive: false },
      );

      // Mouse / pen keep using pointer events.
      joyBase.addEventListener(
        'pointerdown',
        (e) => {
          if (e.pointerType === 'touch') {
            e.preventDefault();
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          this.fireGesture();
          if (this.inputLocked) return;
          if (this.joyPointerId !== null || this.joyTouchId !== null) return;
          this.joyPointerId = e.pointerId;
          try {
            joyBase.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
          const rect = joyBase.getBoundingClientRect();
          this.joyCenterX = rect.left + rect.width / 2;
          this.joyCenterY = rect.top + rect.height / 2;
          this.joyRadius = rect.width * 0.42;
          this.updateJoyFromPoint(e.clientX, e.clientY);
        },
        { passive: false },
      );
    }

    // Window-level tracking for the stick finger / pointer.
    const onTouchMove = (e: TouchEvent) => {
      if (this.joyTouchId === null) return;
      const t = this.findTouch(e.touches, this.joyTouchId) ?? this.findTouch(e.changedTouches, this.joyTouchId);
      if (!t) return;
      if (e.cancelable) e.preventDefault();
      this.updateJoyFromPoint(t.clientX, t.clientY);
    };
    window.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    const onTouchEnd = (e: TouchEvent) => {
      if (this.joyTouchId !== null && this.findTouch(e.changedTouches, this.joyTouchId)) this.releaseJoy();
    };
    window.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });

    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch' || e.pointerId !== this.joyPointerId) return;
        // Mouse released outside the window without a pointerup.
        if (e.pointerType === 'mouse' && e.buttons === 0) {
          this.releaseJoy();
          return;
        }
        this.updateJoyFromPoint(e.clientX, e.clientY);
      },
      { capture: true },
    );
    const endJoyPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (e.pointerId !== this.joyPointerId) return;
      this.releaseJoy();
    };
    window.addEventListener('pointerup', endJoyPointer, { capture: true });
    window.addEventListener('pointercancel', endJoyPointer, { capture: true });
    window.addEventListener('lostpointercapture', endJoyPointer, { capture: true });

    this.bindButton('btn-attack', 'attack');
    this.bindButton('btn-parry', 'parry');
    this.bindButton('btn-dodge', 'dodge');

    // Window-level release for buttons, so sliding a finger off a button still releases it.
    const endButtonPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (e.pointerId === this.attackPointerId) this.releaseAttack();
      if (e.pointerId === this.parryPointerId) this.releaseParry();
      if (e.pointerId === this.dodgePointerId) {
        this.dodgePointerId = null;
        document.getElementById('btn-dodge')?.classList.remove('active');
      }
    };
    window.addEventListener('pointerup', endButtonPointer, { capture: true });
    window.addEventListener('pointercancel', endButtonPointer, { capture: true });
    const endButtonTouch = (e: TouchEvent) => {
      const ch = e.changedTouches;
      for (let i = 0; i < ch.length; i++) {
        const id = ch[i].identifier;
        if (id === this.attackTouchId) this.releaseAttack();
        if (id === this.parryTouchId) this.releaseParry();
        if (id === this.dodgeTouchId) {
          this.dodgeTouchId = null;
          document.getElementById('btn-dodge')?.classList.remove('active');
        }
      }
    };
    window.addEventListener('touchend', endButtonTouch, { capture: true, passive: true });
    window.addEventListener('touchcancel', endButtonTouch, { capture: true, passive: true });
  }

  private bindButton(id: string, kind: 'attack' | 'parry' | 'dodge'): void {
    const el = document.getElementById(id);
    if (!el) return;
    const press = () => {
      this.fireGesture();
      if (this.inputLocked) return false;
      el.classList.add('active');
      if (kind === 'attack') {
        this.touchAttackHeld = true;
        this.attackPressedQueue = true;
      } else if (kind === 'parry') {
        this.touchParryHeld = true;
        this.parryPressedQueue = true;
      } else {
        this.dodgePressedQueue = true;
      }
      return true;
    };
    el.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = e.changedTouches[0];
        if (!t) return;
        if (!press()) return;
        this.activeTouches.add(t.identifier);
        if (kind === 'attack') this.attackTouchId = t.identifier;
        else if (kind === 'parry') this.parryTouchId = t.identifier;
        else this.dodgeTouchId = t.identifier;
      },
      { passive: false },
    );
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (!press()) return;
        if (kind === 'attack') this.attackPointerId = e.pointerId;
        else if (kind === 'parry') this.parryPointerId = e.pointerId;
        else this.dodgePointerId = e.pointerId;
      },
      { passive: false },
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

  /**
   * Release every held input: stick, punch/heavy, parry/block, dodge, mouse buttons.
   * Safe to call every frame; does nothing when nothing is held.
   */
  public resetAll(): void {
    this.releaseJoy();
    this.releaseAttack();
    this.releaseParry();
    this.dodgePointerId = null;
    this.dodgeTouchId = null;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    document.getElementById('btn-dodge')?.classList.remove('active');
  }

  /**
   * While locked (pause menu, dialogue, cinematic) touch controls ignore new presses and
   * anything held is released, so nothing is stuck when control comes back.
   */
  public setInputLocked(locked: boolean): void {
    if (locked === this.inputLocked) return;
    this.inputLocked = locked;
    if (locked) this.resetAll();
  }

  public isJoyActive(): boolean {
    return this.joyPointerId !== null || this.joyTouchId !== null;
  }

  private releaseJoy(): void {
    if (this.joyPointerId === null && this.joyTouchId === null && this.joyX === 0 && this.joyZ === 0) return;
    const pid = this.joyPointerId;
    this.joyPointerId = null;
    this.joyTouchId = null;
    this.joyX = 0;
    this.joyZ = 0;
    if (pid !== null && this.joyBaseEl) {
      try {
        if (this.joyBaseEl.hasPointerCapture(pid)) this.joyBaseEl.releasePointerCapture(pid);
      } catch {
        /* capture already gone */
      }
    }
    if (this.joyKnobEl) {
      this.joyKnobEl.style.transform = 'translate(-50%, -50%)';
    }
  }

  private releaseAttack(): void {
    if (this.touchAttackHeld) this.attackReleasedQueue = true;
    this.touchAttackHeld = false;
    this.attackPointerId = null;
    this.attackTouchId = null;
    document.getElementById('btn-attack')?.classList.remove('active');
  }

  private releaseParry(): void {
    this.touchParryHeld = false;
    this.parryPointerId = null;
    this.parryTouchId = null;
    document.getElementById('btn-parry')?.classList.remove('active');
  }

  private bindGlobalResets(): void {
    const reset = () => {
      this.keys.clear();
      this.activeTouches.clear();
      this.resetAll();
    };
    window.addEventListener('blur', reset);
    window.addEventListener('pagehide', reset);
    window.addEventListener('orientationchange', reset);
    // iOS Safari fires resize when its toolbar shows/hides mid-drag; only reset on a real orientation flip.
    let wasLandscape = window.innerWidth > window.innerHeight;
    window.addEventListener('resize', () => {
      const isLandscape = window.innerWidth > window.innerHeight;
      if (isLandscape !== wasLandscape) {
        wasLandscape = isLandscape;
        reset();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) reset();
    });

    // Track which fingers are on the screen so a lost touchend can be detected.
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    const syncTouches = (e: TouchEvent) => {
      this.lastTouchEventAt = performance.now();
      this.activeTouches.clear();
      const t = e.touches;
      for (let i = 0; i < t.length; i++) this.activeTouches.add(t[i].identifier);
      this.watchdogTouches();
    };
    window.addEventListener('touchstart', syncTouches, opts);
    window.addEventListener('touchmove', syncTouches, opts);
    window.addEventListener('touchend', syncTouches, opts);
    window.addEventListener('touchcancel', syncTouches, opts);

    // Watchdog: stick or button held, but its finger is no longer on the screen.
    window.setInterval(() => {
      if (!this.isJoyActive() && !this.touchAttackHeld && !this.touchParryHeld) return;
      if (this.joyTouchId !== null && !this.activeTouches.has(this.joyTouchId)) this.releaseJoy();
      if (this.attackTouchId !== null && !this.activeTouches.has(this.attackTouchId)) this.releaseAttack();
      if (this.parryTouchId !== null && !this.activeTouches.has(this.parryTouchId)) this.releaseParry();
      // Nothing touched the screen for a while and no fingers are down: drop any stale hold.
      if (
        this.activeTouches.size === 0 &&
        performance.now() - this.lastTouchEventAt > 400 &&
        (this.joyTouchId !== null || this.attackTouchId !== null || this.parryTouchId !== null)
      ) {
        if (this.joyTouchId !== null) this.releaseJoy();
        if (this.attackTouchId !== null) this.releaseAttack();
        if (this.parryTouchId !== null) this.releaseParry();
      }
    }, 150);
  }

  /** Called after the active-touch set is refreshed by any touch event. */
  private watchdogTouches(): void {
    if (this.joyTouchId !== null && !this.activeTouches.has(this.joyTouchId)) this.releaseJoy();
    if (this.attackTouchId !== null && !this.activeTouches.has(this.attackTouchId)) this.releaseAttack();
    if (this.parryTouchId !== null && !this.activeTouches.has(this.parryTouchId)) this.releaseParry();
    if (this.dodgeTouchId !== null && !this.activeTouches.has(this.dodgeTouchId)) {
      this.dodgeTouchId = null;
      document.getElementById('btn-dodge')?.classList.remove('active');
    }
  }

  private findTouch(list: TouchList, id: number): Touch | null {
    for (let i = 0; i < list.length; i++) {
      if (list[i].identifier === id) return list[i];
    }
    return null;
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
