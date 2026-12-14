// Boot the game in headless Chrome through the DevTools protocol, collect console
// errors, and save a screenshot. Usage: node tools/snap.mjs <url> <out.png> [waitMs]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const [url, out, waitMsArg] = process.argv.slice(2);
const waitMs = Number(waitMsArg ?? 2500);
const port = 9333 + Math.floor(Math.random() * 400);

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${port}`, '--window-size=1280,720',
  '--hide-scrollbars', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--user-data-dir=' + process.env.TEMP + '/snap-profile-' + port, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForChrome() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return;
    } catch { /* chrome is not up yet */ }
    await sleep(120);
  }
  throw new Error('chrome did not start');
}

async function newTab(targetUrl) {
  // Newer Chrome only accepts PUT on /json/new.
  for (let i = 0; i < 10; i += 1) {
    const res = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(targetUrl)}`, { method: 'PUT' });
    if (res.ok) return res.json();
    await sleep(150);
  }
  throw new Error('could not open a tab');
}

try {
  await waitForChrome();
  const target = await newTab(url);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const waiting = new Map();
  const errors = [];
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve) => {
    id += 1;
    waiting.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg.result); waiting.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') errors.push(msg.params.entry.text);
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await sleep(waitMs);
  const jpeg = /\.jpe?g$/i.test(out);
  const shot = await send('Page.captureScreenshot', jpeg ? { format: 'jpeg', quality: 90 } : { format: 'png' });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log('saved', out);
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
  ws.close();
} finally {
  chrome.kill();
}
