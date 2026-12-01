// Tareas programadas del despliegue con Docker (reemplaza a Vercel Cron), en hora de Lima:
//  - Notificaciones: lunes a viernes a las 08:30 y 16:30 (GET /api/notificaciones/enviar con CRON_SECRET).
//  - Respaldo de la base: todos los días a las 02:00 (scripts/respaldo.mjs, conserva RESPALDOS_CONSERVAR copias).
import { spawn } from 'node:child_process';

const APP = process.env.APP_URL || 'http://app:3000';
const hechas = new Set();
const ahoraLima = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}`, laborable: !['Sat', 'Sun'].includes(p.weekday) };
};
const log = (evento, datos = {}) => console.log(JSON.stringify({ fecha: new Date().toISOString(), evento, ...datos }));

async function notificar() {
  if (!process.env.CRON_SECRET) return log('notificaciones_omitidas', { motivo: 'falta CRON_SECRET' });
  try {
    const r = await fetch(`${APP}/api/notificaciones/enviar`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(60000) });
    log('notificaciones', { status: r.status, ...(await r.json().catch(() => ({}))) });
  } catch (e) { log('notificaciones_error', { error: e.message }); }
}
function respaldar() {
  return new Promise(res => {
    const p = spawn(process.execPath, ['scripts/respaldo.mjs'], { stdio: 'inherit', env: process.env });
    p.on('exit', code => { log('respaldo', { codigo: code }); res(); });
  });
}
const TAREAS = [
  { nombre: 'notificaciones-manana', cuando: t => t.laborable && t.hora === '08:30', hacer: notificar },
  { nombre: 'notificaciones-tarde', cuando: t => t.laborable && t.hora === '16:30', hacer: notificar },
  { nombre: 'respaldo', cuando: t => t.hora === '02:00', hacer: respaldar },
];
log('programador_iniciado', { app: APP, tareas: TAREAS.map(t => t.nombre) });
setInterval(async () => {
  const t = ahoraLima();
  for (const tarea of TAREAS) {
    const clave = `${tarea.nombre}:${t.fecha}`;
    if (tarea.cuando(t) && !hechas.has(clave)) { hechas.add(clave); await tarea.hacer(); }
  }
  if (hechas.size > 50) for (const c of [...hechas].slice(0, 25)) hechas.delete(c);
}, 20000);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
