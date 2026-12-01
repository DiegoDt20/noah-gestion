import { NextResponse } from "next/server";
import { error, requerir } from "@/lib/acceso";
import { configNotificaciones, enviarPrueba } from "@/lib/notificaciones";

export const runtime = "nodejs";

// Envía una notificación de prueba a los dispositivos de quien la pide.
export async function POST() {
  const a = await requerir();
  if ("r" in a) return a.r;
  if (!configNotificaciones()) return error("Las notificaciones no están configuradas en el servidor", 503);
  const n = await enviarPrueba(a.s);
  if (!n) return error("No hay dispositivos activos con notificaciones. Actívalas de nuevo en este navegador.", 404);
  return NextResponse.json({ ok: true, dispositivos: n }, { headers: { "Cache-Control": "private, no-store" } });
}
