import { query } from "@/lib/db";
import type { Sesion } from "@/lib/auth";
import { semaforos } from "@/lib/semaforo-datos";

export interface ParteProyecto {
  id_proyecto: number; nombre: string; estado: string; fecha_entrega: string; dias_restantes: number;
  total: number; entregadas: number; avance: number;
  entregadas_semana: { titulo: string; responsable: string; fecha: string; a_tiempo: boolean }[];
  semaforo: { verde: number; ambar: number; rojo: number; gris: number };
  riesgos: { id_tarea: number; titulo: string; responsable: string; color: string; motivo: string }[];
  reportes_semana: number;
  sin_reportes: { titulo: string; responsable: string }[];
  alertas: { nuevas: number; atendidas: number; abiertas: number };
  proximas: { titulo: string; responsable: string; fecha_entrega: string }[];
  ultimos_reportes: { id_reporte: number; titulo: string; responsable: string; fecha: string; avance: number; contenido: string }[];
}
export interface Parte { desde: string; hasta: string; proyectos: ParteProyecto[] }

/**
 * Parte semanal (últimos 7 días, hora de Lima) de los proyectos visibles: gerencia y administración ven todos,
 * el jefe de área los suyos. Se incluyen los proyectos abiertos y los cerrados durante la semana.
 */
export async function parteSemanal(s: Sesion, proyecto: number | null = null): Promise<Parte> {
  const [{ desde, hasta }] = await query<{ desde: string; hasta: string }>(
    "SELECT ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date-6)::text desde, (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date::text hasta");
  if (!["gerencia", "administrador", "jefe_area"].includes(s.rol)) return { desde, hasta, proyectos: [] };
  const proys = await query<{ id_proyecto: number; nombre: string; estado: string; fecha_entrega: string; dias_restantes: number; total: number; entregadas: number }>(
    `SELECT p.id_proyecto, p.nombre, p.estado, p.fecha_entrega::text, p.fecha_entrega-$3::date dias_restantes,
            count(t.id_tarea)::int total, count(t.id_tarea) FILTER (WHERE t.estado='entregada')::int entregadas
       FROM proyecto p LEFT JOIN tarea t ON t.id_proyecto=p.id_proyecto
      WHERE ($1::text IN ('gerencia','administrador') OR p.id_jefe=$2) AND ($4::int IS NULL OR p.id_proyecto=$4)
        AND (p.estado<>'entregada' OR EXISTS (SELECT 1 FROM historial_estado h JOIN tarea x ON x.id_tarea=h.id_tarea WHERE x.id_proyecto=p.id_proyecto AND h.fecha_hora::date>=$5::date))
        AND EXISTS (SELECT 1 FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE u.id_usuario=$2 AND u.activo AND r.nombre=$1)
      GROUP BY p.id_proyecto ORDER BY p.fecha_entrega, p.id_proyecto`, [s.rol, s.id, hasta, proyecto, desde]);
  if (!proys.length) return { desde, hasta, proyectos: [] };
  const ids = proys.map(p => p.id_proyecto);

  const tareas = await query<{ id_tarea: number; id_proyecto: number; titulo: string; estado: string; fecha_entrega: string; responsable: string; reportes_semana: number }>(
    `SELECT t.id_tarea, t.id_proyecto, t.titulo, t.estado, t.fecha_entrega::text, u.nombres||' '||u.apellidos responsable,
            (SELECT count(*)::int FROM reporte_avance r WHERE r.id_tarea=t.id_tarea AND r.fecha_reporte BETWEEN $2::date AND $3::date) reportes_semana
       FROM tarea t JOIN usuario u ON u.id_usuario=t.id_responsable WHERE t.id_proyecto=ANY($1::int[]) ORDER BY t.fecha_entrega, t.id_tarea`, [ids, desde, hasta]);
  const entregas = await query<{ id_proyecto: number; titulo: string; responsable: string; fecha: string; a_tiempo: boolean }>(
    `SELECT DISTINCT ON (t.id_tarea) t.id_proyecto, t.titulo, u.nombres||' '||u.apellidos responsable, h.fecha_hora::date::text fecha, h.fecha_hora::date<=t.fecha_entrega a_tiempo
       FROM historial_estado h JOIN tarea t ON t.id_tarea=h.id_tarea JOIN usuario u ON u.id_usuario=t.id_responsable
      WHERE t.id_proyecto=ANY($1::int[]) AND t.estado='entregada' AND h.estado_nuevo='entregada' AND h.fecha_hora::date BETWEEN $2::date AND $3::date
      ORDER BY t.id_tarea, h.fecha_hora DESC`, [ids, desde, hasta]);
  const alertas = await query<{ id_proyecto: number; nuevas: number; atendidas: number; abiertas: number }>(
    `SELECT t.id_proyecto,
            count(*) FILTER (WHERE a.generada_en::date BETWEEN $2::date AND $3::date)::int nuevas,
            count(*) FILTER (WHERE a.atendida_en::date BETWEEN $2::date AND $3::date)::int atendidas,
            count(*) FILTER (WHERE a.estado='abierta' AND a.vigente)::int abiertas
       FROM alerta a JOIN tarea t ON t.id_tarea=a.id_tarea WHERE t.id_proyecto=ANY($1::int[]) GROUP BY t.id_proyecto`, [ids, desde, hasta]);
  // Último reporte de cierre de la semana por tarea: son las fuentes que puede citar la redacción con IA.
  const ultimos = await query<{ id_proyecto: number; id_reporte: number; titulo: string; responsable: string; fecha: string; avance: number; contenido: string }>(
    `SELECT DISTINCT ON (r.id_tarea) t.id_proyecto, r.id_reporte, t.titulo, u.nombres||' '||u.apellidos responsable, r.fecha_reporte::text fecha, r.porcentaje_avance avance, left(r.contenido, 600) contenido
       FROM reporte_avance r JOIN tarea t ON t.id_tarea=r.id_tarea JOIN usuario u ON u.id_usuario=r.id_usuario
      WHERE t.id_proyecto=ANY($1::int[]) AND r.fecha_reporte BETWEEN $2::date AND $3::date
      ORDER BY r.id_tarea, r.fecha_hora DESC, r.id_reporte DESC`, [ids, desde, hasta]);
  const sem = await semaforos(tareas.filter(t => t.estado !== "entregada").map(t => t.id_tarea));
  const limite = new Date(`${hasta}T12:00:00Z`); limite.setUTCDate(limite.getUTCDate() + 7);
  const en7 = limite.toISOString().slice(0, 10);

  return { desde, hasta, proyectos: proys.map(p => {
    const propias = tareas.filter(t => t.id_proyecto === p.id_proyecto), abiertas = propias.filter(t => t.estado !== "entregada");
    const conteo = { verde: 0, ambar: 0, rojo: 0, gris: 0 };
    const riesgos: ParteProyecto["riesgos"] = [];
    for (const t of abiertas) {
      const x = sem.get(t.id_tarea); if (!x || x.color === "entregada") continue;
      conteo[x.color as keyof typeof conteo]++;
      if (x.color === "rojo" || x.color === "ambar") riesgos.push({ id_tarea: t.id_tarea, titulo: t.titulo, responsable: t.responsable, color: x.color, motivo: x.motivo });
    }
    riesgos.sort((a, b) => (a.color === b.color ? 0 : a.color === "rojo" ? -1 : 1));
    const a = alertas.find(x => x.id_proyecto === p.id_proyecto);
    return {
      ...p, avance: p.total ? Math.round((p.entregadas / p.total) * 100) : 0,
      entregadas_semana: entregas.filter(e => e.id_proyecto === p.id_proyecto).map(({ id_proyecto: _, ...e }) => e),
      semaforo: conteo, riesgos,
      reportes_semana: propias.reduce((n, t) => n + t.reportes_semana, 0),
      sin_reportes: abiertas.filter(t => !t.reportes_semana && t.fecha_entrega >= desde).map(t => ({ titulo: t.titulo, responsable: t.responsable })),
      alertas: { nuevas: a?.nuevas ?? 0, atendidas: a?.atendidas ?? 0, abiertas: a?.abiertas ?? 0 },
      proximas: abiertas.filter(t => t.fecha_entrega >= hasta && t.fecha_entrega <= en7).map(t => ({ titulo: t.titulo, responsable: t.responsable, fecha_entrega: t.fecha_entrega })),
      ultimos_reportes: ultimos.filter(u => u.id_proyecto === p.id_proyecto).map(({ id_proyecto: _, ...u }) => u),
    };
  }) };
}
