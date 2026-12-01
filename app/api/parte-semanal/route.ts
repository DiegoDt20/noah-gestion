import { NextResponse } from "next/server";
import { consultarClaude } from "@/lib/claude.mjs";
import { errorRespuestaClaude } from "@/lib/claude-http";
import { error, requerir } from "@/lib/acceso";
import { parteSemanal } from "@/lib/parte-semanal";
import { esquemaParte, SISTEMA_PARTE, validarRedaccion } from "@/lib/parte-ia.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Redacción del parte semanal de un proyecto con IA (gerencia y administración: todos los proyectos; jefe: los suyos). Solo puede citar reportes de la semana del propio proyecto.
export async function POST(req: Request) {
  const a = await requerir(["gerencia", "administrador", "jefe_area"]);
  if ("r" in a) return a.r;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).some(k => k !== "proyecto") || !Number.isSafeInteger(b.proyecto) || b.proyecto < 1 || b.proyecto > 2147483647)
    return error("Indica un proyecto válido");
  const parte = await parteSemanal(a.s, b.proyecto);
  const p = parte.proyectos[0];
  if (!p) return error("Proyecto no disponible", 404);
  const datos = {
    semana: { desde: parte.desde, hasta: parte.hasta },
    proyecto: { nombre: p.nombre, estado: p.estado, fecha_entrega: p.fecha_entrega, dias_restantes: p.dias_restantes, tareas: p.total, tareas_entregadas: p.entregadas, porcentaje_de_tareas_entregadas: p.avance },
    entregadas_en_la_semana: p.entregadas_semana,
    semaforo: p.semaforo, tareas_en_riesgo: p.riesgos.map(({ id_tarea: _, ...r }) => r),
    reportes_en_la_semana: p.reportes_semana, tareas_sin_reportes: p.sin_reportes,
    alertas: p.alertas, proximas_entregas: p.proximas,
    reportes: p.ultimos_reportes,
  };
  let r;
  try { r = await consultarClaude({ sistema: SISTEMA_PARTE, datos, esquema: esquemaParte }); }
  catch (e) { return errorRespuestaClaude(e); }
  let v;
  try { v = validarRedaccion(r, p.ultimos_reportes.map(x => x.id_reporte)); }
  catch { return error("La redacción no pudo verificarse contra los reportes de la semana. Vuelve a intentarlo.", 502); }
  const fuente = (id: number) => { const x = p.ultimos_reportes.find(u => u.id_reporte === id)!; return `${x.titulo} · ${x.responsable} · ${x.fecha.split("-").reverse().join("/")}`; };
  return NextResponse.json({ resumen: v.resumen, puntos: v.puntos.map(x => ({ texto: x.texto, fuentes: x.reportes.map(fuente) })) },
    { headers: { "Cache-Control": "private, no-store" } });
}
