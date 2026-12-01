import { query } from "@/lib/db";
import { factorHistorico, semaforo, type ReporteDia, type Semaforo } from "@/lib/semaforo.mjs";

export type { Semaforo };

/**
 * Semáforo predictivo de varias tareas. Usa los reportes del responsable actual y el factor de realismo
 * del área (tareas entregadas con historial). La consulta no exige alcance: quien llama ya filtró las tareas visibles.
 */
export async function semaforos(ids: number[]): Promise<Map<number, Semaforo>> {
  const out = new Map<number, Semaforo>();
  if (!ids.length) return out;
  const tareas = await query<{ id_tarea: number; estado: string; fecha_entrega: string; id_area: number; hoy: string }>(
    `SELECT t.id_tarea, t.estado, t.fecha_entrega::text, p.id_area, (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date::text hoy
       FROM tarea t JOIN proyecto p ON p.id_proyecto=t.id_proyecto WHERE t.id_tarea=ANY($1::int[])`, [ids]);
  if (!tareas.length) return out;
  const reportes = await query<{ id_tarea: number; fecha: string; avance: number }>(
    `SELECT r.id_tarea, r.fecha_reporte::text fecha, max(r.porcentaje_avance)::int avance
       FROM reporte_avance r JOIN tarea t ON t.id_tarea=r.id_tarea AND r.id_usuario=t.id_responsable
      WHERE r.id_tarea=ANY($1::int[]) GROUP BY r.id_tarea, r.fecha_reporte`, [tareas.map(t => t.id_tarea)]);
  const porTarea = new Map<number, ReporteDia[]>();
  for (const r of reportes) (porTarea.get(r.id_tarea) ?? porTarea.set(r.id_tarea, []).get(r.id_tarea)!).push({ fecha: r.fecha, avance: r.avance });

  // Historial del área: tareas entregadas (con fecha de entrega registrada) y sus reportes.
  const areas = [...new Set(tareas.map(t => t.id_area))];
  const historial = await query<{ id_area: number; id_tarea: number; fecha_entregada: string; fecha: string; avance: number }>(
    `WITH entregadas AS (
       SELECT t.id_tarea, t.id_responsable, p.id_area,
              (SELECT max(h.fecha_hora)::date FROM historial_estado h WHERE h.id_tarea=t.id_tarea AND h.estado_nuevo='entregada')::text fecha_entregada
         FROM tarea t JOIN proyecto p ON p.id_proyecto=t.id_proyecto WHERE t.estado='entregada' AND p.id_area=ANY($1::int[]))
     SELECT e.id_area, e.id_tarea, e.fecha_entregada, r.fecha_reporte::text fecha, max(r.porcentaje_avance)::int avance
       FROM entregadas e JOIN reporte_avance r ON r.id_tarea=e.id_tarea AND r.id_usuario=e.id_responsable
      WHERE e.fecha_entregada IS NOT NULL GROUP BY e.id_area, e.id_tarea, e.fecha_entregada, r.fecha_reporte`, [areas]);
  const factores = new Map<number, number>();
  for (const area of areas) {
    const casos = new Map<number, { fecha_entregada: string; reportes: ReporteDia[] }>();
    for (const h of historial.filter(x => x.id_area === area)) {
      const c = casos.get(h.id_tarea) ?? casos.set(h.id_tarea, { fecha_entregada: h.fecha_entregada, reportes: [] }).get(h.id_tarea)!;
      c.reportes.push({ fecha: h.fecha, avance: h.avance });
    }
    factores.set(area, factorHistorico([...casos.values()]));
  }
  for (const t of tareas)
    out.set(t.id_tarea, semaforo({ estado: t.estado, fecha_entrega: t.fecha_entrega, reportes: porTarea.get(t.id_tarea) ?? [], hoy: t.hoy, factor: factores.get(t.id_area) ?? 1 }));
  return out;
}
