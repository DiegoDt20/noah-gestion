// Evalúa el semáforo predictivo con las tareas ya entregadas de la base: lo recalcula día por día con los reportes
// disponibles en cada momento y mide cuántos atrasos habría anticipado, con cuánta antelación y con cuántas falsas alarmas.
// Uso: npm run evaluar:semaforo   (solo lectura)
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import { evaluarSemaforo, factorHistorico } from '../lib/semaforo.mjs';
import pg from 'pg';

const db = new pg.Client(configDBDesdeEntorno());
await db.connect();
try {
  const filas = (await db.query(`WITH e AS (
      SELECT t.id_tarea, t.id_responsable, t.fecha_entrega::text,
             (SELECT max(h.fecha_hora)::date FROM historial_estado h WHERE h.id_tarea=t.id_tarea AND h.estado_nuevo='entregada')::text fecha_entregada
        FROM tarea t WHERE t.estado='entregada')
    SELECT e.id_tarea, e.fecha_entrega, e.fecha_entregada, r.fecha_reporte::text fecha, max(r.porcentaje_avance)::int avance
      FROM e JOIN reporte_avance r ON r.id_tarea=e.id_tarea AND r.id_usuario=e.id_responsable
     WHERE e.fecha_entregada IS NOT NULL GROUP BY 1,2,3,4 ORDER BY 1,4`)).rows;
  const tareas = new Map();
  for (const f of filas) {
    const t = tareas.get(f.id_tarea) ?? tareas.set(f.id_tarea, { fecha_entrega: f.fecha_entrega, fecha_entregada: f.fecha_entregada, reportes: [] }).get(f.id_tarea);
    t.reportes.push({ fecha: f.fecha, avance: f.avance });
  }
  const lista = [...tareas.values()];
  const factor = factorHistorico(lista);
  const mostrar = (titulo, r) => {
    console.log(`\n${titulo}`);
    console.log(`  Entregadas tarde: ${r.tardias} · anticipadas por el semáforo: ${r.anticipadas}${r.deteccion === null ? '' : ` (${r.deteccion} %)`}`);
    console.log(`  Anticipación media: ${r.anticipacion_media === null ? '—' : `${r.anticipacion_media} días laborables antes de vencer`}`);
    console.log(`  Entregadas a tiempo: ${r.puntuales} · falsas alarmas: ${r.falsas_alarmas} · precisión: ${r.precision === null ? '—' : `${r.precision} %`}`);
  };
  console.log(`Tareas entregadas con reportes e historial: ${lista.length}`);
  mostrar('Sin ajuste del historial', evaluarSemaforo(lista));
  mostrar(`Con ajuste del historial (factor ${factor})`, evaluarSemaforo(lista, factor));
  if (lista.length < 10) console.log('\nAviso: con menos de 10 tareas el resultado es solo orientativo.');
} finally { await db.end(); }
