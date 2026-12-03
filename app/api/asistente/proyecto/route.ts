import { NextResponse } from "next/server";
import { error, requerir } from "@/lib/acceso";
import { query } from "@/lib/db";
import { errorRespuestaClaude } from "@/lib/claude-http";
import { preguntarAlProyecto, type Turno } from "@/lib/asistente-proyecto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Asistente del proyecto con herramientas: avance, personas, reportes, documentos y repositorio de GitHub.
// Gerencia y administración: todos los proyectos; jefe de área: los suyos.
export async function POST(req: Request) {
  const a = await requerir(["gerencia", "administrador", "jefe_area"]);
  if ("r" in a) return a.r;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).some(k => !["proyecto", "pregunta", "historial"].includes(k))
    || !Number.isSafeInteger(b.proyecto) || b.proyecto < 1 || b.proyecto > 2147483647
    || typeof b.pregunta !== "string" || !b.pregunta.trim() || b.pregunta.length > 2000)
    return error("Indica un proyecto y escribe una pregunta de hasta 2000 caracteres");
  const historial: Turno[] = [];
  if (b.historial !== undefined) {
    if (!Array.isArray(b.historial) || b.historial.length > 6) return error("Historial no válido");
    for (const t of b.historial) {
      if (!t || typeof t.pregunta !== "string" || typeof t.respuesta !== "string" || t.pregunta.length > 2000 || t.respuesta.length > 6000) return error("Historial no válido");
      historial.push({ pregunta: t.pregunta, respuesta: t.respuesta });
    }
  }
  const permitido = await query(
    `SELECT 1 FROM proyecto p JOIN usuario u ON u.id_usuario=$1 AND u.activo JOIN rol r ON r.id_rol=u.id_rol AND r.nombre=$2
      WHERE p.id_proyecto=$3 AND ($2 IN ('gerencia','administrador') OR ($2='jefe_area' AND p.id_jefe=$1))`, [a.s.id, a.s.rol, b.proyecto]);
  if (!permitido.length) return error("Proyecto no disponible", 404);
  const pregunta = b.pregunta.trim();
  let r;
  try { r = await preguntarAlProyecto(b.proyecto, pregunta, historial); }
  catch (e) { return errorRespuestaClaude(e); }
  await query("INSERT INTO consulta_asistente (id_usuario,id_proyecto,id_documento,pregunta,respuesta,fecha_hora) VALUES ($1,$2,NULL,$3,$4,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima'))",
    [a.s.id, b.proyecto, pregunta, r.respuesta + (r.fuentes.length ? `\n\nConsultado: ${r.fuentes.join(" · ")}` : "")]);
  return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } });
}
