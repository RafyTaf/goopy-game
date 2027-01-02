import type { Interactable } from './types';

export interface ActiveInteractState {
  interactable: Interactable;
  progress: number; // 0..1
  prompt: ReturnType<Interactable['getPrompt']>;
}

export class InteractableSystem {
  private items: Interactable[] = [];
  private activeId: string | null = null;
  private holdTimer = 0;
  private repeatCooldown = 0;
  private keyHeld = false;
  private touchHeld = false;
  private bound = false;
  private touchId: number | null = null;
  private pointerId: number | null = null;
  private touchBtnEl: HTMLElement | null = null;
  private locked = false;

  public clear(): void {
    this.items = [];
    this.activeId = null;
    this.holdTimer = 0;
    this.repeatCooldown = 0;
  }

  public register(item: Interactable): void {
    this.items.push(item);
  }

  public bindControls(touchBtn: HTMLElement | null): void {
    if (this.bound) return;
    this.bound = true;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyE' || e.code === 'KeyF') {
        this.keyHeld = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyE' || e.code === 'KeyF') {
        this.keyHeld = false;
      }
    });
    window.addEventListener('blur', () => {
      this.keyHeld = false;
      this.releaseTouch();
    });

    if (touchBtn) {
      this.touchBtnEl = touchBtn;
      touchBtn.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (this.locked) return;
          const t = e.changedTouches[0];
          if (!t) return;
          this.touchId = t.identifier;
          this.touchHeld = true;
          touchBtn.classList.add('active');
        },
        { passive: false },
      );
      touchBtn.addEventListener(
        'pointerdown',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.pointerType === 'touch' || this.locked) return;
          this.pointerId = e.pointerId;
          this.touchHeld = true;
          touchBtn.classList.add('active');
        },
        { passive: false },
      );
      const endTouch = (e: TouchEvent) => {
        if (this.touchId === null) return;
        const ch = e.changedTouches;
        for (let i = 0; i < ch.length; i++) {
          if (ch[i].identifier === this.touchId) {
            this.releaseTouch();
            return;
          }
        }
        // Watchdog: our finger is no longer among the touches on screen.
        let present = false;
        for (let i = 0; i < e.touches.length; i++) if (e.touches[i].identifier === this.touchId) present = true;
        if (!present) this.releaseTouch();
      };
      window.addEventListener('touchend', endTouch, { capture: true, passive: true });
      window.addEventListener('touchcancel', endTouch, { capture: true, passive: true });
      window.addEventListener('touchmove', endTouch, { capture: true, passive: true });
      window.addEventListener('touchstart', endTouch, { capture: true, passive: true });
      const endPointer = (e: PointerEvent) => {
        if (e.pointerType === 'touch' || this.pointerId === null || e.pointerId !== this.pointerId) return;
        this.releaseTouch();
      };
      window.addEventListener('pointerup', endPointer, { capture: true });
      window.addEventListener('pointercancel', endPointer, { capture: true });
    }
    const reset = () => {
      this.keyHeld = false;
      this.releaseTouch();
    };
    window.addEventListener('pagehide', reset);
    window.addEventListener('orientationchange', reset);
    window.addEventListener('resize', reset);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) reset();
    });
  }

  private releaseTouch(): void {
    this.touchHeld = false;
    this.touchId = null;
    this.pointerId = null;
    this.touchBtnEl?.classList.remove('active');
  }

  /** Release the hold and ignore new presses while menus/cinematics are up. */
  public setLocked(locked: boolean): void {
    if (locked && !this.locked) this.releaseTouch();
    this.locked = locked;
  }

  public isInteractHeld(): boolean {
    return this.keyHeld || this.touchHeld;
  }

  /** Programmatic trigger for headless tests or instant tap */
  public triggerNearest(playerX: number, playerZ: number): boolean {
    const nearest = this.findNearest(playerX, playerZ);
    if (!nearest) return false;
    return nearest.onComplete();
  }

  public findNearest(playerX: number, playerZ: number): Interactable | null {
    let best: Interactable | null = null;
    let bestDistSq = Infinity;
    for (const item of this.items) {
      if (!item.isAvailable()) continue;
      const dx = item.x - playerX;
      const dz = item.z - playerZ;
      const dSq = dx * dx + dz * dz;
      if (dSq <= item.radius * item.radius && dSq < bestDistSq) {
        best = item;
        bestDistSq = dSq;
      }
    }
    return best;
  }

  public update(dt: number, playerX: number, playerZ: number): ActiveInteractState | null {
    if (this.repeatCooldown > 0) {
      this.repeatCooldown = Math.max(0, this.repeatCooldown - dt);
    }

    const nearest = this.findNearest(playerX, playerZ);
    if (!nearest) {
      this.activeId = null;
      this.holdTimer = 0;
      return null;
    }

    if (this.activeId !== nearest.id) {
      this.activeId = nearest.id;
      this.holdTimer = 0;
    }

    const prompt = nearest.getPrompt();
    const held = this.isInteractHeld();

    if (held && this.repeatCooldown <= 0) {
      this.holdTimer += dt;
      if (this.holdTimer >= nearest.holdDuration) {
        this.holdTimer = 0;
        const ok = nearest.onComplete();
        this.repeatCooldown = nearest.repeatable && ok ? 0.08 : 0.35;
      }
    } else if (!held) {
      this.holdTimer = Math.max(0, this.holdTimer - dt * 3.5);
    }

    return {
      interactable: nearest,
      progress: Math.min(1, this.holdTimer / Math.max(0.05, nearest.holdDuration)),
      prompt,
    };
  }
}
