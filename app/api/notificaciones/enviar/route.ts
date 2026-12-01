import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { error } from "@/lib/acceso";
import { configNotificaciones, enviarNotificaciones } from "@/lib/notificaciones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const igual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Envío programado de recordatorios y alertas. Lo invoca Vercel Cron (GET con «Authorization: Bearer CRON_SECRET»)
// o «npm run notificar» en local. No usa sesión: la ruta es pública en el middleware y se protege con el secreto.
export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET?.trim();
  if (!secreto || secreto.length < 16) return error("El envío programado no está configurado (CRON_SECRET)", 503);
  if (!igual(req.headers.get("authorization") ?? "", `Bearer ${secreto}`)) return error("No autorizado", 401);
  if (!configNotificaciones()) return error("Las notificaciones no están configuradas en el servidor", 503);
  const r = await enviarNotificaciones();
  console.log(JSON.stringify({ evento: "notificaciones_enviadas", ...r }));
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
