// App instalable y notificaciones push: validación de suscripciones, composición de avisos, API, envío programado y archivos públicos.
// No envía notificaciones reales: las suscripciones de prueba se borran antes de ejecutar el envío.
// Requiere el servidor (con claves VAPID y CRON_SECRET) y la base de demostración activos.
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import { componerMensajes, suscripcionValida, turno } from '../lib/notificaciones-datos.mjs';
import * as webpush from 'web-push';
import assert from 'node:assert/strict';
import pg from 'pg';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const lanza = (fn, m) => { assert.throws(fn, m); checks++; };
const keys = { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' };
const FCM = 'https://fcm.googleapis.com/fcm/send/prueba-' + Date.now();

// web-push 4 solo tiene exportaciones con nombre: el código debe importarlas así.
ok(typeof webpush.sendNotification === 'function' && typeof webpush.generateVAPIDKeys === 'function' && !('default' in webpush), 'web-push expone sendNotification y generateVAPIDKeys con nombre');

// ---------- Suscripciones ----------
eq(suscripcionValida({ endpoint: FCM, keys }).endpoint, FCM, 'Suscripción de Chrome (FCM)');
ok(suscripcionValida({ endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc', keys }), 'Suscripción de Firefox');
ok(suscripcionValida({ endpoint: 'https://web.push.apple.com/QGx', keys }), 'Suscripción de Safari');
for (const malo of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://u:p@fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'no-url'])
  lanza(() => suscripcionValida({ endpoint: malo, keys }), `Destino rechazado: ${malo}`);
lanza(() => suscripcionValida({ endpoint: FCM, keys: { p256dh: 'con espacios', auth: 'x' } }), 'Claves inválidas');
lanza(() => suscripcionValida(null), 'Suscripción nula');

// ---------- Composición de avisos ----------
const rec = (titulo, id_responsable, visto = false) => ({ titulo, momento: 'inicio_dia', id_responsable, visto });
const base = { id_usuario: 7, hoy: '2026-11-30', turno: 'manana', enviadas: new Set(), alertas: [] };
let m = componerMensajes({ ...base, rol: 'colaborador', recordatorios: [rec('Login', 7), rec('Reportes', 7), rec('Ajena', 9), rec('Vista', 7, true)] });
eq(m.map(x => [x.clave, x.titulo]), [['rec:2026-11-30:manana', 'Tienes 2 reportes pendientes']], 'Colaborador: solo sus pendientes sin ver');
ok(m[0].cuerpo.includes('Login (inicio del día)'), 'El cuerpo nombra las tareas');
eq(componerMensajes({ ...base, rol: 'colaborador', recordatorios: [rec('Login', 7)], enviadas: new Set(['rec:2026-11-30:manana']) }), [], 'No repite en el mismo turno');
eq(componerMensajes({ ...base, rol: 'colaborador', turno: 'tarde', recordatorios: [rec('Login', 7)], enviadas: new Set(['rec:2026-11-30:manana']) }).length, 1, 'Sí avisa en el turno siguiente');
eq(componerMensajes({ ...base, rol: 'jefe_area', recordatorios: [rec('A', 9), rec('B', 10)] })[0].titulo, '2 reportes pendientes en tus proyectos', 'Jefe: pendientes del equipo');
const al = (id_alerta, tipo) => ({ id_alerta, tipo, titulo: `Tarea ${id_alerta}`, proyecto: 'P' });
m = componerMensajes({ ...base, rol: 'jefe_area', recordatorios: [], alertas: [al(1, 'riesgo_atraso'), al(2, 'sin_reporte'), al(3, 'tarea_vencida')], enviadas: new Set(['alerta:3']) });
eq(m.map(x => [x.clave, x.titulo]), [['alerta:1', 'Riesgo de atraso']], 'Solo alertas nuevas de riesgo o vencimiento');
eq(componerMensajes({ ...base, rol: 'jefe_area', recordatorios: [], alertas: [1, 2, 3, 4, 5, 6].map(i => al(i, 'riesgo_atraso')) }).length, 4, 'Máximo 4 avisos por envío');
eq([turno(8), turno(12), turno(13), turno(17)], ['manana', 'manana', 'tarde', 'tarde'], 'Turnos de envío');

// ---------- API y archivos públicos ----------
const url = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const db = new pg.Client(configDBDesdeEntorno());
const req = async (ruta, { cookie, method = 'GET', body, headers = {} } = {}) => {
  const r = await fetch(url + ruta, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const t = await r.text(); let data; try { data = JSON.parse(t); } catch { data = t; }
  return { status: r.status, data, tipo: r.headers.get('content-type') };
};
async function login(n) { const r = await fetch(url + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo: `${n}@noahtech.pe`, clave: process.env.DEMO_PASSWORD || 'Demo2026!' }) }); assert.equal(r.status, 200); return r.headers.get('set-cookie').split(';')[0]; }
try {
  await db.connect();
  const man = await req('/manifest.webmanifest');
  eq([man.status, man.data.short_name, man.data.display], [200, 'NOAH TECH', 'standalone'], 'Manifiesto público');
  eq(man.data.icons.filter(i => ['192x192', '512x512'].includes(i.sizes)).length >= 2, true, 'Íconos de 192 y 512');
  const sw = await req('/sw.js');
  ok(sw.status === 200 && sw.data.includes("addEventListener('push'"), 'Service worker público');
  eq((await req('/iconos/icono-192.png')).status, 200, 'Ícono público');
  eq((await req('/api/notificaciones')).status, 401, 'La API exige sesión');

  const carlos = await login('carlos');
  const clave = (await req('/api/notificaciones', { cookie: carlos })).data.clave_publica;
  ok(typeof clave === 'string' && clave.length > 60, 'Clave pública VAPID disponible');
  eq((await req('/api/notificaciones', { cookie: carlos, method: 'POST', body: { endpoint: 'https://127.0.0.1/x', keys } })).status, 400, 'Rechaza destinos no admitidos');
  eq((await req('/api/notificaciones', { cookie: carlos, method: 'POST', body: { endpoint: FCM, keys } })).status, 201, 'Guarda la suscripción');
  eq((await req('/api/notificaciones', { cookie: carlos, method: 'POST', body: { endpoint: FCM, keys } })).status, 201, 'Repetir no duplica');
  eq((await db.query('SELECT count(*)::int n FROM suscripcion_push WHERE endpoint=$1', [FCM])).rows[0].n, 1, 'Una sola fila por navegador');
  eq((await req('/api/notificaciones', { cookie: carlos, method: 'DELETE', body: { endpoint: FCM } })).status, 200, 'Quita la suscripción');
  eq((await db.query('SELECT count(*)::int n FROM suscripcion_push WHERE endpoint=$1', [FCM])).rows[0].n, 0, 'Suscripción borrada');
  eq((await req('/api/notificaciones/prueba', { cookie: carlos, method: 'POST' })).status, 404, 'Prueba sin dispositivos');

  eq((await req('/api/notificaciones/enviar')).status, 401, 'Envío programado sin secreto');
  eq((await req('/api/notificaciones/enviar', { headers: { Authorization: 'Bearer incorrecto' } })).status, 401, 'Envío programado con secreto incorrecto');
  const otras = (await db.query('SELECT count(*)::int n FROM suscripcion_push')).rows[0].n;
  if (!otras && process.env.CRON_SECRET) {
    const env = await req('/api/notificaciones/enviar', { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
    eq([env.status, env.data.personas, env.data.mensajes], [200, 0, 0], 'Envío programado autorizado (sin dispositivos: no sale tráfico)');
  }
  console.log(`Notificaciones y app instalable: ${checks} verificaciones correctas.`);
} finally {
  await db.query('DELETE FROM suscripcion_push WHERE endpoint=$1', [FCM]).catch(() => {});
  await db.end();
}
