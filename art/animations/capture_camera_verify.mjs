
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = '/workspace/goopy-game/art/animations/previews';
fs.mkdirSync(OUT_DIR, { recursive: true });

const srv = spawn('npx', ['vite', 'preview', '--port', '4175', '--host', '127.0.0.1'], {
  cwd: '/workspace/goopy-game',
  stdio: 'pipe',
});

await new Promise((resolve) => {
  srv.stdout.on('data', (d) => {
    if (d.toString().includes('4175')) resolve();
  });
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
  '--remote-debugging-port=9225',
  '--window-size=1280,720',
  'about:blank',
], { stdio: 'pipe' });

await new Promise((r) => setTimeout(r, 1800));

const targets = await (await fetch('http://127.0.0.1:9225/json/list')).json();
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
  if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
    consoleErrors.push(msg.params.type + ': ' + msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push('EXCEPTION: ' + (msg.params.exceptionDetails.text || JSON.stringify(msg.params.exceptionDetails)));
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
  await send('Page.navigate', { url: 'http://127.0.0.1:4175/' });

  for (let i = 0; i < 40; i++) {
    const ready = await evalJS('Boolean(window.__goopyGame?.playerRig?.isLoaded?.() && window.__goopyGame?.enemies?.[0]?.rig?.isLoaded?.())');
    if (ready) break;
    await new Promise((r) => setTimeout(r, 250));
  }

  const clipCount = await evalJS('window.__goopyGame.playerRig.getClipNames().length');
  console.log('Loaded Goopy clips:', clipCount);

  // 1. Desktop 1280x720 — New ~25° camera during lock-on Cross impact
  await evalJS(`(() => {
    const g = window.__goopyGame;
    const e = g.enemies[0];
    g.player.x = -1.0; g.player.z = 0.4; g.player.rotation = Math.atan2(2.0, -0.8);
    e.ai.x = 1.0; e.ai.z = -0.4; e.ai.rotation = Math.atan2(-2.0, 0.8);
    g.lockedEnemyId = e.id;
    g.player.state = 'attack_active';
    g.player.currentAttack = { name: 'CROSS', hand: 'right', windup: 0.07, active: 0.09, recovery: 0.14, damage: 24, range: 2.45, arcRad: 2.2, lungeSpeed: 0, knockback: 0 };
    g.player.stateTimer = 0.04; g.player.stateDuration = 0.09;
    g.playerRig.update(g.player.getVisualState(true), 0.10);
    e.ai.state = 'hitstun'; e.ai.hp = 76; e.ai.guard = 40;
    e.rig.update(e.ai.getVisualState(true), 0.05);
    g.camTarget.x = -0.2; g.camTarget.z = 0.08;
    g.updateCamera(1.0);
    g.renderer.render(g.scene, g.camera);
  })()`);
  await new Promise((r) => setTimeout(r, 120));
  await screenshot('cam_desktop_1280x720.png');

  // 2. Phone landscape 844x390 with touch controls visible
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await evalJS(`(() => {
    window.dispatchEvent(new Event('resize'));
    document.body.classList.add('touch-device');
    const tc = document.getElementById('touch-controls');
    if (tc) tc.classList.remove('hidden');
    const g = window.__goopyGame;
    g.player.state = 'move'; g.player.vx = 5.5; g.player.vz = -1.5;
    g.playerRig.update(g.player.getVisualState(true), 0.14);
    g.updateCamera(1.0);
    g.renderer.render(g.scene, g.camera);
  })()`);
  await new Promise((r) => setTimeout(r, 150));
  await screenshot('cam_phone_844x390.png');

  // 3. iPad landscape 1180x820 with touch controls visible
  await send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 820, deviceScaleFactor: 2, mobile: true });
  await evalJS(`(() => {
    window.dispatchEvent(new Event('resize'));
    const g = window.__goopyGame;
    g.player.state = 'idle'; g.player.vx = 0; g.player.vz = 0;
    g.playerRig.update(g.player.getVisualState(true), 0.10);
    g.updateCamera(1.0);
    g.renderer.render(g.scene, g.camera);
  })()`);
  await new Promise((r) => setTimeout(r, 150));
  await screenshot('cam_ipad_1180x820.png');

  console.log('CONSOLE_ERRORS:', JSON.stringify(consoleErrors));
} finally {
  ws.close();
  chrome.kill();
  srv.kill();
}
