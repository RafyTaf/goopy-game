import type { ActiveInteractState } from './InteractableSystem';
import type { AllyFighter } from './AllyAI';
import type { MysteryBoxState } from './MysteryBoxSystem';
import { WAVES_PERK_STATIONS } from './WavesMap';
import type { PerkId, PointsPopup, WavesStats } from './types';

function renderGameIcon(key: string): string {
  switch (key) {
    case 'speed':
    case 'bolt':
      return '<svg class="hud-svg-ico" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><polygon points="9.5,1 3,9 7.5,9 6.5,15 13,7 8.5,7" fill="currentColor"/></svg>';
    case 'heart':
      return '<svg class="hud-svg-ico" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 14s-5.5-3.4-5.5-7.4A3.3 3.3 0 0 1 8 4.4a3.3 3.3 0 0 1 5.5 2.2C13.5 10.6 8 14 8 14z" fill="currentColor"/></svg>';
    case 'fist':
      return '<svg class="hud-svg-ico" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="3" y="4" width="10" height="8.5" rx="3" fill="currentColor"/><rect x="5" y="2.2" width="6" height="3" rx="1.2" fill="currentColor"/></svg>';
    case 'shield':
      return '<svg class="hud-svg-ico" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 1.5L13.5 3.6v4.3c0 3.3-2.4 5.7-5.5 6.8-3.1-1.1-5.5-3.5-5.5-6.8V3.6L8 1.5z" fill="currentColor"/></svg>';
    case 'crown':
      return '<svg class="hud-svg-ico" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><polygon points="2,12.5 2,5 5.5,8 8,3.5 10.5,8 14,5 14,12.5" fill="currentColor"/></svg>';
    default:
      return '<svg class="hud-svg-ico" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><polygon points="8,1.2 10.1,5.6 15,6.2 11.4,9.6 12.3,14.5 8,12.1 3.7,14.5 4.6,9.6 1,6.2 5.9,5.6" fill="currentColor"/></svg>';
  }
}

export class WavesHUD {
  private rootEl = document.getElementById('waves-hud')!;
  private roundBadgeEl = document.getElementById('waves-round-badge')!;
  private roundNumberEl = document.getElementById('waves-round-num')!;
  private roundTalliesEl = document.getElementById('waves-round-tallies')!;
  private roomNameEl = document.getElementById('waves-room-name')!;
  private enemiesLeftEl = document.getElementById('waves-enemies-left');
  private statusStripEl = document.getElementById('waves-status-strip');
  private pointsValueEl = document.getElementById('waves-points-val')!;
  private popupsContainerEl = document.getElementById('waves-points-popups')!;
  private interactBoxEl = document.getElementById('waves-interact-prompt')!;
  private interactTitleEl = document.getElementById('waves-interact-title')!;
  private interactSubEl = document.getElementById('waves-interact-sub')!;
  private interactFillEl = document.getElementById('waves-interact-fill')!;
  private touchInteractBtn = document.getElementById('btn-waves-interact')!;
  private boxBannerEl = document.getElementById('waves-box-banner')!;
  private boxIconEl = document.getElementById('waves-box-icon')!;
  private boxNameEl = document.getElementById('waves-box-name')!;
  private alliesListEl = document.getElementById('waves-allies-list')!;
  private gameoverOverlay = document.getElementById('waves-gameover-overlay')!;
  private goSurvivedEl = document.getElementById('waves-go-survived')!;
  private goKillsEl = document.getElementById('waves-go-kills')!;
  private goPointsEl = document.getElementById('waves-go-points')!;
  private goBestEl = document.getElementById('waves-go-best')!;
  private goDoorsEl = document.getElementById('waves-go-doors');

  private lastRoundShown = -1;
  private lastPointsShown = -1;
  private roundPulseTimer = 0;

  public getTouchInteractButton(): HTMLElement | null {
    return this.touchInteractBtn;
  }

  public setVisible(visible: boolean): void {
    this.rootEl.classList.toggle('hidden', !visible);
    if (!visible) {
      this.interactBoxEl.classList.add('hidden');
      this.touchInteractBtn.classList.add('hidden');
      this.boxBannerEl.classList.add('hidden');
      this.gameoverOverlay.classList.add('hidden');
    }
  }

  public showGameOver(stats: WavesStats): void {
    this.gameoverOverlay.classList.remove('hidden');
    this.goSurvivedEl.textContent = `You survived ${stats.round} ${stats.round === 1 ? 'round' : 'rounds'}`;
    this.goKillsEl.textContent = String(stats.kills);
    this.goPointsEl.textContent = String(stats.totalPointsEarned);
    this.goBestEl.textContent = String(stats.bestRound);
    if (this.goDoorsEl) this.goDoorsEl.textContent = String(stats.doorsOpened);
  }

  public hideGameOver(): void {
    this.gameoverOverlay.classList.add('hidden');
  }

  public triggerRoundTransition(round: number): void {
    this.roundPulseTimer = 2.2;
    this.roundBadgeEl.classList.remove('round-pulse');
    void this.roundBadgeEl.offsetWidth;
    this.roundBadgeEl.classList.add('round-pulse');
    this.renderRoundNumber(round);
  }

  public spawnPointsPopup(popup: PointsPopup): void {
    const el = document.createElement('div');
    const positive = popup.amount >= 0;
    el.className = 'waves-pts-popup ' + (positive ? 'gain' : 'spend');
    const sign = positive ? '+' : '';
    el.textContent = `${sign}${popup.amount}`;
    this.popupsContainerEl.appendChild(el);
    window.setTimeout(() => {
      el.remove();
    }, 950);
  }

  public update(
    dt: number,
    round: number,
    points: number,
    roomName: string,
    interact: ActiveInteractState | null,
    boxState: MysteryBoxState,
    allies: readonly AllyFighter[],
    enemiesRemaining = 0,
    ownedPerks?: ReadonlySet<PerkId>,
    doublePointsTimer = 0,
    instaKoTimer = 0,
  ): void {
    if (this.roundPulseTimer > 0) {
      this.roundPulseTimer = Math.max(0, this.roundPulseTimer - dt);
      if (this.roundPulseTimer <= 0) {
        this.roundBadgeEl.classList.remove('round-pulse');
      }
    }

    if (round !== this.lastRoundShown) {
      this.renderRoundNumber(round);
    }

    if (points !== this.lastPointsShown) {
      this.lastPointsShown = points;
      this.pointsValueEl.textContent = String(points);
    }

    this.roomNameEl.textContent = roomName;
    if (this.enemiesLeftEl) {
      this.enemiesLeftEl.textContent = enemiesRemaining > 0 ? `${enemiesRemaining} LEFT` : 'CLEAR';
    }
    if (this.statusStripEl) {
      let pills = '';
      if (ownedPerks && ownedPerks.size > 0) {
        for (const p of WAVES_PERK_STATIONS) {
          if (ownedPerks.has(p.id)) {
            pills += `<span class="waves-perk-pill" style="border-color:${p.accentCss};color:${p.accentCss}">${renderGameIcon(p.icon)}<span>${p.name}</span></span>`;
          }
        }
      }
      if (doublePointsTimer > 0) {
        pills += `<span class="waves-powerup-pill" style="border-color:#fde047;color:#fde047">2× PTS ${Math.ceil(doublePointsTimer)}s</span>`;
      }
      if (instaKoTimer > 0) {
        pills += `<span class="waves-powerup-pill" style="border-color:#f87171;color:#f87171">INSTA-KO ${Math.ceil(instaKoTimer)}s</span>`;
      }
      if (this.statusStripEl.innerHTML !== pills) {
        this.statusStripEl.innerHTML = pills;
      }
    }

    // Interact prompt + contextual touch button
    if (interact) {
      this.interactBoxEl.classList.remove('hidden');
      this.touchInteractBtn.classList.remove('hidden');
      this.interactTitleEl.textContent = interact.prompt.title;
      const sub = interact.prompt.subtitle ?? '';
      this.interactSubEl.textContent = sub;
      this.interactSubEl.classList.toggle('hidden', sub.length === 0);
      this.interactBoxEl.classList.toggle('unaffordable', !interact.prompt.affordable);
      this.interactFillEl.style.width = `${Math.round(interact.progress * 100)}%`;
      this.touchInteractBtn.textContent = interact.interactable.kind === 'barricade' ? 'REBUILD' : 'BUY / USE';
    } else {
      this.interactBoxEl.classList.add('hidden');
      this.touchInteractBtn.classList.add('hidden');
    }

    // Mystery Box roulette banner
    const showBox = boxState.phase === 'rolling' || boxState.phase === 'presenting';
    this.boxBannerEl.classList.toggle('hidden', !showBox);
    if (showBox) {
      this.boxIconEl.innerHTML = renderGameIcon(boxState.displayedAlly.iconEmoji);
      this.boxIconEl.style.color = boxState.displayedAlly.accentHex;
      this.boxNameEl.textContent =
        boxState.phase === 'presenting'
          ? `ALLY JOINED: ${boxState.displayedAlly.displayName}!`
          : `ROLLING: ${boxState.displayedAlly.displayName}`;
      this.boxNameEl.style.color = boxState.displayedAlly.accentHex;
    }

    // Active Allies chips
    if (allies.length === 0) {
      if (this.alliesListEl.childElementCount > 0) this.alliesListEl.innerHTML = '';
    } else {
      let html = '';
      for (const a of allies) {
        const pct = Math.max(0, Math.min(100, Math.round((a.hp / a.maxHp) * 100)));
        html += `<div class="waves-ally-chip" style="border-color:${a.def.accentHex}">
          <span class="ally-ico" style="color:${a.def.accentHex}">${renderGameIcon(a.def.iconEmoji)}</span>
          <div class="ally-info">
            <div class="ally-name">${a.def.displayName}</div>
            <div class="ally-hp-track"><div class="ally-hp-fill" style="width:${pct}%;background:${a.def.accentHex}"></div></div>
          </div>
        </div>`;
      }
      this.alliesListEl.innerHTML = html;
    }
  }

  private renderRoundNumber(round: number): void {
    this.lastRoundShown = round;
    if (round <= 5) {
      // Classic Zombies tally marks for rounds 1..5!
      this.roundNumberEl.classList.add('hidden');
      this.roundTalliesEl.classList.remove('hidden');
      let marks = '';
      for (let i = 0; i < round; i++) {
        marks += `<span class="tally-mark${i === 4 ? ' tally-slash' : ''}"></span>`;
      }
      this.roundTalliesEl.innerHTML = marks;
    } else {
      this.roundTalliesEl.classList.add('hidden');
      this.roundNumberEl.classList.remove('hidden');
      this.roundNumberEl.textContent = String(round);
    }
  }
}
