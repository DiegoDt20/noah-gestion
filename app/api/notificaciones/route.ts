import { NextResponse } from "next/server";
import { cuerpoObjeto, error, requerir } from "@/lib/acceso";
import { query } from "@/lib/db";
import { configNotificaciones } from "@/lib/notificaciones";
import { suscripcionValida } from "@/lib/notificaciones-datos.mjs";

export const runtime = "nodejs";
const sinCache = { "Cache-Control": "private, no-store" };

// Clave pública para suscribirse (null si el servidor no tiene notificaciones configuradas).
export async function GET() {
  const a = await requerir();
  if ("r" in a) return a.r;
  return NextResponse.json({ clave_publica: configNotificaciones()?.publica ?? null }, { headers: sinCache });
}

// Guarda la suscripción del navegador para la persona en sesión (un mismo navegador pasa a la última cuenta que lo registró).
export async function POST(req: Request) {
  const a = await requerir();
  if ("r" in a) return a.r;
  if (!configNotificaciones()) return error("Las notificaciones no están configuradas en el servidor", 503);
  let s;
  try { s = suscripcionValida(await cuerpoObjeto(req)); } catch (e) { return error(e instanceof Error ? e.message : "Suscripción no válida"); }
  const n = (await query<{ n: number }>("SELECT count(*)::int n FROM suscripcion_push WHERE id_usuario=$1", [a.s.id]))[0].n;
  if (n >= 10) return error("Alcanzaste el máximo de 10 dispositivos con notificaciones. Desactiva alguno.", 409);
  await query(`INSERT INTO suscripcion_push (id_usuario, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
    ON CONFLICT (endpoint) DO UPDATE SET id_usuario=EXCLUDED.id_usuario, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth`, [a.s.id, s.endpoint, s.p256dh, s.auth]);
  return NextResponse.json({ ok: true }, { status: 201, headers: sinCache });
}

// Quita la suscripción de este navegador.
export async function DELETE(req: Request) {
  const a = await requerir();
  if ("r" in a) return a.r;
  const b = await cuerpoObjeto(req);
  if (!b || typeof b.endpoint !== "string" || b.endpoint.length > 1000) return error("Suscripción no válida");
  await query("DELETE FROM suscripcion_push WHERE id_usuario=$1 AND endpoint=$2", [a.s.id, b.endpoint]);
  return NextResponse.json({ ok: true }, { headers: sinCache });
}
