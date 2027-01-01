'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.KALTECH_URL || 'http://localhost:3210/';
const PORT = Number(process.env.KALTECH_CDP_PORT) || 9333;
const PROFILE = path.join(ROOT, '.chrome-layar2');
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (_) { /* belum siap */ }
    if (Date.now() - start > timeoutMs) throw new Error('Waktu habis menunggu ' + label);
    await sleep(300);
  }
}

async function ensureServer() {
  const up = async () => (await fetch(APP, { signal: AbortSignal.timeout(1500) })).ok;
  try { if (await up()) return; } catch (_) { /* belum jalan */ }
  console.log('  Server belum berjalan — menyalakan server.js ...');
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  await waitFor(up, 20000, 'server Kaltech');
}

function launchBrowser() {
  const exe = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('Google Chrome / Microsoft Edge tidak ditemukan.');
  fs.mkdirSync(PROFILE, { recursive: true });
  const args = [
    '--user-data-dir=' + PROFILE,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-crash-restore-bubble',
    '--disable-features=Translate',
    '--force-device-scale-factor=1',
    '--remote-debugging-port=' + PORT,
    '--remote-allow-origins=*',
    '--new-window',
    '--window-position=-1920,0',
    '--window-size=1600,900',
    'about:blank',
  ];
  const child = spawn(exe, args, { detached: true, stdio: 'ignore' });
  child.unref();
  return child.pid;
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const api = {
      closed: false,
      onClose: null,
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const mid = ++id;
          pending.set(mid, { res, rej });
          ws.send(JSON.stringify({ id: mid, method, params }));
        });
      },
      close() { try { ws.close(); } catch (_) { /* sudah tertutup */ } },
    };
    ws.onopen = () => resolve(api);
    ws.onerror = () => reject(new Error('Gagal terhubung ke Chrome DevTools.'));
    ws.onclose = () => {
      api.closed = true;
      if (api.onClose) api.onClose();
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.rej(new Error(msg.error.message)); else p.res(msg.result);
      }
    };
  });
}

function bringToFront(pid) {
  const { execFileSync } = require('node:child_process');
  const ps = [
    'Add-Type @"',
    'using System; using System.Runtime.InteropServices;',
    'public class KaltechFg {',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);',
    '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
    '  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);',
    '}',
    '"@',
    `$h = (Get-Process -Id ${pid}).MainWindowHandle`,
    'if ($h -eq [IntPtr]::Zero) { Write-Output "no-window"; exit 0 }',
    '[KaltechFg]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)',
    '[KaltechFg]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)',
    'Start-Sleep -Milliseconds 80',
    '[KaltechFg]::SetForegroundWindow($h) | Out-Null',
    'Start-Sleep -Milliseconds 250',
    'Write-Output ([KaltechFg]::GetForegroundWindow() -eq $h)',
  ].join('\n');
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 15000 }).trim();
    return out.split(/\r?\n/).pop() === 'True';
  } catch (_) { return false; }
}

(async () => {
  console.log('Menyiapkan Kaltech Workspace di layar kedua...');
  await ensureServer();

  let page = null;
  let browserPid = null;
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    page = list.find((t) => t.type === 'page');
  } catch (_) { /* browser belum jalan */ }
  if (!page) {
    browserPid = launchBrowser();
    page = await waitFor(async () => {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      return list.find((t) => t.type === 'page' && t.url === 'about:blank') || list.find((t) => t.type === 'page');
    }, 25000, 'jendela Chrome di layar kedua');
  }

  const cdp = await connect(page.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const evalJs = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('Halaman error: ' + (r.exceptionDetails.text || ''));
    return r.result.value;
  };
  await cdp.send('Page.navigate', { url: APP });
  await waitFor(() => evalJs('document.readyState === "complete"'), 15000, 'halaman login');
  await sleep(700);

  const login = await evalJs(`fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ username: 'ceo', password: 'kaltech123' }) }).then(r => r.json()).catch(() => null)`);
  if (!login || !login.user) console.log('  (Login otomatis gagal — silakan login manual di jendela layar kedua.)');

  await cdp.send('Page.navigate', { url: APP + '?r=' + Date.now() + '#/dashboard' });
  await waitFor(() => evalJs('document.readyState === "complete"'), 15000, 'dashboard');
  await sleep(2500);

  const { windowId } = await cdp.send('Browser.getWindowForTarget', { targetId: page.id });
  const setBounds = (bounds) => cdp.send('Browser.setWindowBounds', { windowId, bounds });
  const readState = () => evalJs('({ iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio, sw: screen.width, sh: screen.height, href: location.href, title: document.title })');
  try { await cdp.send('Emulation.clearDeviceMetricsOverride'); } catch (_) { /* tidak ada override */ }

  const goFullscreen = async () => {
    await setBounds({ windowState: 'normal', left: -1920, top: 0, width: 1600, height: 900 });
    await sleep(900);
    await setBounds({ windowState: 'fullscreen' });
    await sleep(2500);
    try { await cdp.send('Emulation.clearDeviceMetricsOverride'); } catch (_) { /* tidak ada override */ }
    await sleep(600);
    return readState();
  };

  let st = await goFullscreen();
  if (st.iw !== st.sw || st.ih !== st.sh) {
    // Chrome kadang belum melepas ukuran jendela lama setelah fullscreen pertama — ulangi sekali lagi.
    await setBounds({ windowState: 'normal' });
    await sleep(800);
    st = await goFullscreen();
  }

  console.log(`  Layar kedua: ${st.iw}x${st.ih} @${st.dpr} — ${st.title}`);
  if (st.iw === st.sw && st.ih === st.sh) console.log('  Kaltech Workspace tampil penuh di layar kedua.');
  else console.log('  Catatan: ukuran viewport tidak persis memenuhi layar; periksa tampilan di layar kedua.');
  if (browserPid) {
    const focused = bringToFront(browserPid);
    if (!focused) console.log('  (Klik jendela dashboard di layar kedua agar tampil paling depan.)');
  }
  console.log('  Biarkan jendela ini terbuka selama dashboard layar kedua aktif (boleh diminimalkan).');
  await new Promise((resolve) => { if (cdp.closed) resolve(); else cdp.onClose = resolve; });
  console.log('  Jendela layar kedua ditutup — selesai.');
  process.exit(0);
})().catch((err) => { console.error('Gagal:', err.message); process.exit(1); });
