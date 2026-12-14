// Drive the real game in headless Chrome with real input events and check the state after
// each step. Usage: node tools/play.mjs <url> [step]...
// Steps: click:x,y  key:Code  wait:ms  shot:out.png  eval:js
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const [url, ...steps] = process.argv.slice(2);
const port = 9333 + Math.floor(Math.random() * 400);

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${port}`, '--window-size=1280,720',
  '--hide-scrollbars', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--user-data-dir=' + process.env.TEMP + '/play-profile-' + port, 'about:blank',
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
  await sleep(1200);

  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + ' ' + (res.exceptionDetails.exception?.description ?? ''));
    return res.result.value;
  };

  for (const step of steps) {
    const [kind, ...rest] = step.split(':');
    const arg = rest.join(':');
    if (kind === 'click') {
      const [x, y] = arg.split(',').map(Number);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      }
    } else if (kind === 'key') {
      const keyMap = { Enter: 'Enter', Escape: 'Escape', KeyE: 'e', Tab: 'Tab', KeyH: 'h', KeyM: 'm', Digit1: '1', Digit2: '2', Backspace: 'Backspace' };
      const key = keyMap[arg] ?? arg;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code: arg, key, windowsVirtualKeyCode: key === 'Enter' ? 13 : key === 'Escape' ? 27 : key.toUpperCase().charCodeAt(0) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code: arg, key, windowsVirtualKeyCode: key === 'Enter' ? 13 : key === 'Escape' ? 27 : key.toUpperCase().charCodeAt(0) });
    } else if (kind === 'wait') {
      await sleep(Number(arg));
    } else if (kind === 'shot') {
      const res = await send('Page.captureScreenshot', { format: 'png' });
      mkdirSync(dirname(arg), { recursive: true });
      writeFileSync(arg, Buffer.from(res.data, 'base64'));
      console.log('shot', arg);
    } else if (kind === 'eval') {
      console.log('eval', arg, '=>', JSON.stringify(await evaluate(arg)));
    } else if (kind === 'evalfile') {
      console.log('evalfile', arg, '=>', JSON.stringify(await evaluate(readFileSync(arg, 'utf8'))));
    }
    await sleep(120);
  }
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
  ws.close();
} finally {
  chrome.kill();
}
