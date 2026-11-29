// Revisión automática de la interfaz en celular (375 px) y computadora (1366 px) con Chromium sin ventana.
// Detecta desbordes horizontales, errores de consola, imágenes/controles sin nombre accesible y guarda capturas.
// Uso: TEST_BASE_URL=http://127.0.0.1:3002 npm run revisar:interfaz   (capturas en INTERFAZ_DIR o en el temporal)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const salida = process.env.INTERFAZ_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'noah-interfaz-'));
const navegador = process.env.CHROMIUM || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(fs.existsSync);
if (!navegador) { console.error('No se encontró Chromium. Define CHROMIUM con la ruta del navegador.'); process.exit(1); }
const CLAVE = process.env.DEMO_PASSWORD || 'Demo2026!';
const espera = ms => new Promise(r => setTimeout(r, ms));

const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'noah-chromium-'));
const puerto = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(navegador, ['--headless=new', `--remote-debugging-port=${puerto}`, `--user-data-dir=${perfil}`, '--no-first-run', '--disable-gpu', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });

let ws, id = 0; const pendientes = new Map(); const eventos = [];
const cdp = (method, params = {}, sessionId) => new Promise((ok, mal) => { const n = ++id; pendientes.set(n, { ok, mal }); ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })); });

async function login(correo) {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo, clave: CLAVE }) });
  if (r.status !== 200) throw new Error(`No se pudo iniciar sesión como ${correo}: ${r.status}`);
  return r.headers.get('set-cookie').split(';')[0].split('=')[1];
}

const RECORRIDO = {
  'admin@noahtech.pe': ['/', '/usuarios', '/proyectos', '/proyectos/1', '/alertas', '/documentos', '/reportes'],
  'jefe@noahtech.pe': ['/', '/proyectos/1', '/tareas/1/reportes', '/reportes', '/alertas', '/recordatorios'],
  'carlos@noahtech.pe': ['/', '/mis-tareas', '/tareas/1/reportes', '/recordatorios', '/proyectos'],
  'gerencia@noahtech.pe': ['/', '/proyectos', '/reportes'],
  '': ['/login'],
};
const ANCHOS = [{ n: 'celular', w: 375, h: 812, movil: true }, { n: 'computadora', w: 1366, h: 900, movil: false }];

const hallazgos = [];
try {
  let info;
  for (let i = 0; i < 50 && !info; i++) { await espera(200); info = await fetch(`http://127.0.0.1:${puerto}/json/version`).then(r => r.json()).catch(() => null); }
  if (!info) throw new Error('Chromium no respondió');
  ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pendientes.has(d.id)) { const p = pendientes.get(d.id); pendientes.delete(d.id); d.error ? p.mal(new Error(d.error.message)) : p.ok(d.result); } else if (d.method) eventos.push(d); });

  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  for (const m of ['Page.enable', 'Runtime.enable', 'Network.enable', 'Log.enable']) await cdp(m, {}, s);

  for (const [correo, rutas] of Object.entries(RECORRIDO)) {
    await cdp('Network.clearBrowserCookies', {}, s);
    if (correo) await cdp('Network.setCookie', { name: 'token', value: await login(correo), url: base, httpOnly: true }, s);
    const rol = correo.split('@')[0] || 'anonimo';
    for (const a of ANCHOS) {
      await cdp('Emulation.setDeviceMetricsOverride', { width: a.w, height: a.h, deviceScaleFactor: 1, mobile: a.movil }, s);
      for (const ruta of rutas) {
        eventos.length = 0;
        await cdp('Page.navigate', { url: base + ruta }, s);
        for (let i = 0; i < 60 && !eventos.some(e => e.method === 'Page.loadEventFired'); i++) await espera(100);
        await espera(500);
        const { result } = await cdp('Runtime.evaluate', { returnByValue: true, expression: `(() => {
          const ancho = document.documentElement.clientWidth;
          const desbordes = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); if (!r.width || r.right <= ancho + 1) return false;
            for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return false; } return true; })
            .slice(0, 5).map(e => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' (' + Math.round(e.getBoundingClientRect().right) + 'px)');
          const sinNombre = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea')].filter(e => {
            if (e.closest('dialog:not([open])') || e.offsetParent === null) return false;
            const n = (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || e.getAttribute('placeholder') || '').trim();
            const etiqueta = e.id && document.querySelector('label[for="' + e.id + '"]'); return !n && !etiqueta && !e.closest('label'); }).slice(0, 5).map(e => e.outerHTML.slice(0, 90));
          const pequenos = [...document.querySelectorAll('button, a[href], select, input[type=checkbox]')].filter(e => { if (e.offsetParent === null) return false; const r = e.getBoundingClientRect(); return r.width && r.height && (r.width < 24 || r.height < 24); }).length;
          return { url: location.pathname, titulo: document.querySelector('h1')?.textContent?.trim().slice(0, 50) || '', scroll: document.documentElement.scrollWidth, ancho, desbordes, sinNombre, pequenos, error: /Application error|Unhandled Runtime Error|Internal Server Error/.test(document.body.innerText) };
        })()` }, s);
        const v = result.value;
        const fallidos = eventos.filter(e => e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !/favicon/.test(e.params.response.url)).map(e => `${e.params.response.status} ${new URL(e.params.response.url).pathname}`);
        const consola = [...eventos.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error' && !/Failed to load resource/.test(e.params.entry.text))).map(e => (e.params.exceptionDetails?.exception?.description || e.params.entry?.text || '').slice(0, 140)), ...fallidos];
        const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, s);
        const archivo = path.join(salida, `${rol}-${a.n}${ruta.replace(/\//g, '_') || '_inicio'}.png`);
        fs.writeFileSync(archivo, Buffer.from(data, 'base64'));
        const problemas = [];
        if (v.url !== ruta.split('?')[0]) problemas.push(`redirigido a ${v.url}`);
        if (v.scroll > v.ancho + 1) problemas.push(`desborde horizontal ${v.scroll}px > ${v.ancho}px: ${v.desbordes.join(', ') || 'sin elemento identificado'}`);
        if (v.sinNombre.length) problemas.push(`controles sin nombre accesible: ${v.sinNombre.join(' | ')}`);
        if (v.error) problemas.push('pantalla de error');
        if (consola.length) problemas.push(`consola: ${consola.join(' | ')}`);
        if (a.movil && v.pequenos) problemas.push(`${v.pequenos} controles menores de 24 px`);
        hallazgos.push({ rol, ancho: a.n, ruta, titulo: v.titulo, problemas });
        console.log(`${problemas.length ? '!' : '✔'} ${rol.padEnd(9)} ${a.n.padEnd(11)} ${ruta.padEnd(20)} ${problemas.join(' ; ')}`);
      }
    }
  }
  const con = hallazgos.filter(h => h.problemas.length).length;
  console.log(`\n${hallazgos.length} vistas revisadas, ${con} con observaciones. Capturas: ${salida}`);
  fs.writeFileSync(path.join(salida, 'hallazgos.json'), JSON.stringify(hallazgos, null, 2));
} finally {
  ws?.close(); proc.kill('SIGTERM'); await espera(300);
  fs.rmSync(perfil, { recursive: true, force: true });
}
