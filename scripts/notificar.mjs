// Ejecuta en local el envío programado de notificaciones (lo mismo que hace Vercel Cron en producción).
// Uso: npm run notificar   (requiere la aplicación en marcha, CRON_SECRET y las claves VAPID en .env.local)
const base = process.env.NOTIFICAR_URL || `http://127.0.0.1:${process.env.PORT || 3002}`;
if (!process.env.CRON_SECRET) { console.error('✖ Falta CRON_SECRET en .env.local'); process.exit(1); }
const r = await fetch(`${base}/api/notificaciones/enviar`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } }).catch(e => { console.error(`✖ No se pudo conectar con ${base}: ${e.message}`); process.exit(1); });
const d = await r.json().catch(() => ({}));
if (!r.ok) { console.error(`✖ ${r.status}: ${d.error || 'error'}`); process.exit(1); }
console.log(`✔ ${d.personas} personas con notificaciones · ${d.mensajes} avisos · ${d.entregas} entregas a dispositivos`);
