
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = '/workspace/goopy-game/art/animations/previews';
fs.mkdirSync(OUT_DIR, { recursive: true });

const srv = spawn('npx', ['vite', 'preview', '--port', '4176', '--host', '127.0.0.1'], {
  cwd: '/workspace/goopy-game',
  stdio: 'pipe',
});

await new Promise((resolve) => {
  srv.stdout.on('data', (d) => { if (d.toString().includes('4176')) resolve(); });
  setTimeout(resolve, 2500);
});

const chrome = spawn('google-chrome', [
  '--headless=new',
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--remote-debugging-port=9226',
  '--window-size=1280,720',
  'about:blank',
], { stdio: 'pipe' });

await new Promise((r) => setTimeout(r, 1800));

const targets = await (await fetch('http://127.0.0.1:9226/json/list')).json();
const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

let msgId = 0;
const pending = new Map();
const consoleErrors = [];

ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data.toString());
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  }
};

await new Promise((resolve) => { ws.onopen = resolve; });

function send(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJS(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  return res.result?.value;
}

async function screenshot(filename) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  console.log('Saved', outPath);
}

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:4176/' });

  // Wait for game & click Play if title screen is active
  for (let i = 0; i < 40; i++) {
    const hasGame = await evalJS('Boolean(window.__goopyGame)');
    if (hasGame) break;
    await new Promise((r) => setTimeout(r, 250));
  }

  // Click any start/play button if present on mission title screen
  await evalJS(`(() => {
    const btn = document.querySelector('#btn-start-mission, #btn-play, button.start-btn, .mission-btn');
    if (btn) btn.click();
    const g = window.__goopyGame;
    if (g && g.mission && typeof g.startMission === 'function') {
      try { g.startMission(); } catch {}
    }
  })()`);

  for (let i = 0; i < 40; i++) {
    const ready = await evalJS('Boolean(window.__goopyGame?.playerRig?.isLoaded?.() && window.__goopyGame?.enemies?.[0]?.rig?.isLoaded?.())');
    if (ready) break;
    await new Promise((r) => setTimeout(r, 250));
  }

  const info = await evalJS(`(() => {
    const g = window.__goopyGame;
    const e = g.enemies[0];
    return {
      goopyClips: g.playerRig.getClipNames().length,
      enemyClips: e ? e.rig.getClipNames().length : 0,
      hasCounterSeq: g.playerRig.getClipNames().includes('Counter_Seq_A'),
      hasExecTitan: g.playerRig.getClipNames().includes('Execution_Titan_A'),
      hasEnemyCountered: e ? e.rig.getClipNames().includes('Countered_A') : false,
    };
  })()`);
  console.log('MODEL_INFO:', JSON.stringify(info));

  // Verify 3-hit light combo alternates hands & clips: JAB (left, Jab) -> CROSS (right, Cross) -> HOOK (left, Hook)
  const comboLog = await evalJS(`(() => {
    const g = window.__goopyGame;
    const out = [];
    const empty = { moveX:0, moveZ:0, attackJustPressed:false, attackHeld:false, attackJustReleased:false, parryJustPressed:false, parryHeld:false, dodgeJustPressed:false };
    g.player.reset();
    for (let step = 0; step < 3; step++) {
      g.player.update(0.016, step * 0.5, { ...empty, attackJustPressed: true }, null, false, false, {});
      g.playerRig.update(g.player.getVisualState(false), 0.02);
      out.push({
        step,
        name: g.player.currentAttack?.name,
        hand: g.player.currentAttack?.hand,
        clip: g.playerRig.getCurrentClipName(),
      });
      // Advance through attack into recovery window
      for (let t = 0; t < 16; t++) {
        g.player.update(0.016, step * 0.5 + t * 0.016, empty, null, false, false, {});
      }
    }
    return out;
  })()`);
  console.log('COMBO_CHECK:', JSON.stringify(comboLog));

  // 1. Desktop Normal Counter mid-sequence (uppercut climax!)
  await evalJS(`(() => {
    const g = window.__goopyGame;
    const e = g.enemies[0];
    if (!e) return;
    g.player.reset();
    g.player.x = -0.8; g.player.z = 0.0;
    e.ai.x = 0.9; e.ai.z = 0.0; e.ai.spawnScale = 1; e.ai.hp = e.ai.spec.maxHp;
    g.triggerCinematicDemo(false, 'A');
    // Advance to final hit contact (t ~ 0.76s -> frame ~23)
    g.cinematicCounter.step(0.74, (px,pz,pr,ex,ez,er)=>{ g.player.x=px; g.player.z=pz; g.player.rotation=pr; e.ai.x=ex; e.ai.z=ez; e.ai.rotation=er; }, ()=>{}, ()=>{});
    g.playerRig.update(g.player.getVisualState(true), 0.74);
    e.rig.update(e.ai.getVisualState(true), 0.74);
    g.effects.spawnSparks(0.05, 1.15, 0.0, 0xfde047, 12, 3.2, 8.5, 0.85);
    g.effects.spawnPunchStreak(-0.4, 1.1, 0.0, g.player.rotation, 0xfde047, 1.35);
    g.updateCamera(1.0);
    g.renderer.render(g.scene, g.camera);
  })()`);
  await new Promise((r) => setTimeout(r, 120));
  await screenshot('cin_counter_desktop.png');

  // 2. Desktop Execution mid-sequence (home-run launch climax!)
  await evalJS(`(() => {
    const g = window.__goopyGame;
    const e = g.enemies[0];
    if (!e) return;
    g.cinematicCounter.clear();
    g.playerRig.setCinematicClip(null);
    e.rig.setCinematicClip(null);
    g.player.x = -0.8; g.player.z = 0.0;
    e.ai.x = 0.9; e.ai.z = 0.0; e.ai.spawnScale = 1; e.ai.hp = 40;
    g.triggerCinematicDemo(true, 'A');
    g.cinematicCounter.step(1.12, (px,pz,pr,ex,ez,er)=>{ g.player.x=px; g.player.z=pz; g.player.rotation=pr; e.ai.x=ex; e.ai.z=ez; e.ai.rotation=er; }, ()=>{}, ()=>{});
    g.playerRig.update(g.player.getVisualState(true), 1.12);
    e.rig.update(e.ai.getVisualState(true), 1.12);
    g.effects.spawnSparks(0.05, 1.25, 0.0, 0xfde047, 14, 3.5, 9.5, 0.90);
    g.effects.spawnImpactRing(0.05, 0.15, 0.0, 0xfde047, 0.35, 2.2, 0.22);
    g.updateCamera(1.0);
    g.renderer.render(g.scene, g.camera);
  })()`);
  await new Promise((r) => setTimeout(r, 120));
  await screenshot('cin_exec_desktop.png');

  // 3. Phone landscape 844x390 Normal Counter
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await evalJS(`(() => {
    window.dispatchEvent(new Event('resize'));
    document.body.classList.add('touch-device');
    const tc = document.getElementById('touch-controls');
    if (tc) tc.classList.remove('hidden');
    const g = window.__goopyGame;
    const e = g.enemies[0];
    if (!e) return;
    g.cinematicCounter.clear();
    g.playerRig.setCinematicClip(null);
    e.rig.setCinematicClip(null);
    e.ai.spawnScale = 1; g.player.x = -0.8; g.player.z = 0; e.ai.x = 0.9; e.ai.z = 0; g.triggerCinematicDemo(false, 'B');
    g.cinematicCounter.step(0.78, (px,pz,pr,ex,ez,er)=>{ g.player.x=px; g.player.z=pz; g.player.rotation=pr; e.ai.x=ex; e.ai.z=ez; e.ai.rotation=er; }, ()=>{}, ()=>{});
    g.playerRig.update(g.player.getVisualState(true), 0.78);
    e.rig.update(e.ai.getVisualState(true), 0.78);
    g.updateCamera(1.0);
    g.renderer.render(g.scene, g.camera);
  })()`);
  await new Promise((r) => setTimeout(r, 120));
  await screenshot('cin_counter_phone.png');

  // 4. Phone landscape 844x390 Execution Flatten
  await evalJS(`(() => {
    const g = window.__goopyGame;
    const e = g.enemies[0];
    if (!e) return;
    g.cinematicCounter.clear();
    g.playerRig.setCinematicClip(null);
    e.rig.setCinematicClip(null);
    e.ai.spawnScale = 1; g.player.x = -0.8; g.player.z = 0; e.ai.x = 0.9; e.ai.z = 0; g.triggerCinematicDemo(true, 'B');
    g.cinematicCounter.step(1.12, (px,pz,pr,ex,ez,er)=>{ g.player.x=px; g.player.z=pz; g.player.rotation=pr; e.ai.x=ex; e.ai.z=ez; e.ai.rotation=er; }, ()=>{}, ()=>{});
    g.playerRig.update(g.player.getVisualState(true), 1.12);
    e.rig.update(e.ai.getVisualState(true), 1.12);
    g.updateCamera(1.0);
    g.renderer.render(g.scene, g.camera);
  })()`);
  await new Promise((r) => setTimeout(r, 120));
  await screenshot('cin_exec_phone.png');

  console.log('CONSOLE_ERRORS:', JSON.stringify(consoleErrors));
} finally {
  ws.close();
  chrome.kill();
  srv.kill();
  process.exit(0);
}
