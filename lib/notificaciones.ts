// web-push 4 es un módulo ESM sin exportación por defecto.
import { sendNotification } from "web-push";
import { query } from "@/lib/db";
import type { Sesion } from "@/lib/auth";
import { listarRecordatorios } from "@/lib/recordatorios";
import { consultarAlertas } from "@/lib/alertas";
import { componerMensajes, turno, type Mensaje } from "@/lib/notificaciones-datos.mjs";

/** Claves VAPID del servidor. Sin ellas, las notificaciones quedan desactivadas. */
export function configNotificaciones() {
  const publica = process.env.VAPID_PUBLIC_KEY?.trim(), privada = process.env.VAPID_PRIVATE_KEY?.trim(), sujeto = process.env.VAPID_SUBJECT?.trim();
  return publica && privada && sujeto ? { publica, privada, sujeto } : null;
}

type Fila = { id_suscripcion: number; endpoint: string; p256dh: string; auth: string };

/** Envía un mensaje a todas las suscripciones de una persona; borra las que el navegador ya anuló. Devuelve cuántas lo recibieron. */
async function enviar(subs: Fila[], m: Mensaje): Promise<number> {
  const cfg = configNotificaciones();
  if (!cfg) throw new Error("Notificaciones sin configurar");
  let ok = 0;
  for (const s of subs) {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ titulo: m.titulo, cuerpo: m.cuerpo.slice(0, 300), url: m.url }),
        { vapidDetails: { subject: cfg.sujeto, publicKey: cfg.publica, privateKey: cfg.privada }, TTL: 6 * 3600, timeout: 10000 });
      ok++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await query("DELETE FROM suscripcion_push WHERE id_suscripcion=$1", [s.id_suscripcion]);
      else console.error(JSON.stringify({ evento: "push_fallido", status: status ?? null }));
    }
  }
  return ok;
}

/** Notificación de prueba para quien la pide. */
export async function enviarPrueba(s: Sesion): Promise<number> {
  const subs = await query<Fila>("SELECT id_suscripcion, endpoint, p256dh, auth FROM suscripcion_push WHERE id_usuario=$1", [s.id]);
  return enviar(subs, { clave: "prueba", titulo: "Notificaciones activadas", cuerpo: "Así llegarán los recordatorios y los avisos de riesgo de NOAH TECH.", url: "/recordatorios" });
}

/**
 * Revisa a cada persona con suscripciones y envía sus recordatorios pendientes y las alertas nuevas de riesgo o vencimiento.
 * Cada aviso se registra para no repetirlo. Pensado para un proceso programado (dos veces al día).
 */
export async function enviarNotificaciones(): Promise<{ personas: number; mensajes: number; entregas: number }> {
  if (!configNotificaciones()) throw new Error("Notificaciones sin configurar");
  const [{ hoy, hora }] = await query<{ hoy: string; hora: number }>(
    "SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date::text hoy, extract(hour FROM CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::int hora");
  const personas = await query<{ id: number; nombre: string; correo: string; rol: Sesion["rol"]; id_area: number | null }>(
    `SELECT DISTINCT u.id_usuario id, u.nombres||' '||u.apellidos nombre, u.correo, r.nombre rol, u.id_area
       FROM suscripcion_push s JOIN usuario u ON u.id_usuario=s.id_usuario JOIN rol r ON r.id_rol=u.id_rol WHERE u.activo`);
  let mensajes = 0, entregas = 0;
  for (const p of personas) {
    const s: Sesion = { id: p.id, nombre: p.nombre, correo: p.correo, rol: p.rol, id_area: p.id_area };
    const enviadas = new Set((await query<{ clave: string }>("SELECT clave FROM notificacion_envio WHERE id_usuario=$1 AND enviado_en > (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima') - interval '14 days'", [p.id])).map(x => x.clave));
    const recordatorios = await listarRecordatorios(s);
    const alertas = (await consultarAlertas(s, { estado: "abierta", pagina: 1 })).alertas; // cada rol, con su propio alcance
    const lista = componerMensajes({ id_usuario: p.id, rol: p.rol, recordatorios, alertas, enviadas, hoy, turno: turno(hora) });
    if (!lista.length) continue;
    const subs = await query<Fila>("SELECT id_suscripcion, endpoint, p256dh, auth FROM suscripcion_push WHERE id_usuario=$1", [p.id]);
    for (const m of lista) {
      const n = await enviar(subs, m);
      await query("INSERT INTO notificacion_envio (id_usuario, clave) VALUES ($1,$2) ON CONFLICT DO NOTHING", [p.id, m.clave]);
      mensajes++; entregas += n;
    }
  }
  await query("DELETE FROM notificacion_envio WHERE enviado_en < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima') - interval '30 days'");
  return { personas: personas.length, mensajes, entregas };
}
