import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

// Comprobación de salud para monitores externos (UptimeRobot, Better Stack, etc.).
// Pública y sin detalles internos: solo indica si la aplicación y la base responden.
export async function GET() {
  const inicio = Date.now();
  try {
    await Promise.race([
      query("SELECT 1 FROM usuario LIMIT 1"),
      new Promise((_, rechazar) => setTimeout(() => rechazar(new Error("tiempo agotado")), 3000)),
    ]);
    return NextResponse.json({ estado: "ok", base: "ok", ms: Date.now() - inicio }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error(JSON.stringify({ evento: "salud_fallida", fecha: new Date().toISOString() }));
    return NextResponse.json({ estado: "degradado", base: "sin_respuesta" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
