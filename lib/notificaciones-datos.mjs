// Notificaciones push: validación de suscripciones y composición de mensajes (funciones puras).

// Servicios de push de los navegadores. Limitar el destino evita que una suscripción falsa haga que el
// servidor envíe solicitudes a direcciones internas o arbitrarias.
const SERVICIOS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

/** Valida una suscripción del navegador. Devuelve { endpoint, p256dh, auth } o lanza un Error. */
export function suscripcionValida(s) {
  if (!s || typeof s !== 'object' || typeof s.endpoint !== 'string' || s.endpoint.length > 1000) throw new Error('Suscripción no válida');
  let url;
  try { url = new URL(s.endpoint); } catch { throw new Error('Suscripción no válida'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !SERVICIOS.some(r => r.test(url.hostname))) throw new Error('Servicio de notificaciones no admitido');
  const k = s.keys;
  const b64 = v => typeof v === 'string' && /^[A-Za-z0-9_-]+={0,2}$/.test(v);
  if (!k || !b64(k.p256dh) || !b64(k.auth) || k.p256dh.length > 200 || k.auth.length > 50) throw new Error('Claves de la suscripción no válidas');
  return { endpoint: url.href, p256dh: k.p256dh, auth: k.auth };
}

const MOMENTO = { inicio_dia: 'inicio del día', fin_dia: 'cierre del día', cada_3_dias: 'reporte cada 3 días' };
const lista = (xs, f) => xs.slice(0, 3).map(f).join(' · ') + (xs.length > 3 ? ` y ${xs.length - 3} más` : '');

/**
 * Mensajes para una persona. Como mucho uno de recordatorios por turno (mañana/tarde) y uno por alerta nueva.
 * entrada: { id_usuario, rol, recordatorios: [{titulo, momento, id_responsable, visto}], alertas: [{id_alerta, tipo, titulo, proyecto}],
 *            enviadas: Set<string>, hoy, turno: 'manana'|'tarde' }
 * salida: [{ clave, titulo, cuerpo, url }]
 */
export function componerMensajes({ id_usuario, rol, recordatorios, alertas, enviadas, hoy, turno }) {
  const out = [];
  const pendientes = recordatorios.filter(r => !r.visto);
  const propios = pendientes.filter(r => r.id_responsable === id_usuario);
  const clave = `rec:${hoy}:${turno}`;
  if (!enviadas.has(clave)) {
    if (rol === 'colaborador' && propios.length)
      out.push({ clave, titulo: `Tienes ${propios.length} ${propios.length === 1 ? 'reporte pendiente' : 'reportes pendientes'}`, cuerpo: lista(propios, r => `${r.titulo} (${MOMENTO[r.momento] ?? r.momento})`), url: '/recordatorios' });
    else if (rol !== 'colaborador' && pendientes.length)
      out.push({ clave, titulo: `${pendientes.length} ${pendientes.length === 1 ? 'reporte pendiente' : 'reportes pendientes'} en tus proyectos`, cuerpo: lista(pendientes, r => r.titulo), url: '/recordatorios' });
  }
  for (const a of alertas) {
    if (!['riesgo_atraso', 'tarea_vencida'].includes(a.tipo) || enviadas.has(`alerta:${a.id_alerta}`)) continue;
    out.push({ clave: `alerta:${a.id_alerta}`, titulo: a.tipo === 'riesgo_atraso' ? 'Riesgo de atraso' : 'Tarea vencida', cuerpo: `${a.titulo} · ${a.proyecto}`, url: '/alertas' });
    if (out.length >= 4) break; // evita una ráfaga de avisos
  }
  return out;
}

/** Turno del envío según la hora de Lima: los recordatorios se envían como mucho una vez por turno. */
export const turno = hora => (hora < 13 ? 'manana' : 'tarde');
