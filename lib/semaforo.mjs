// Semáforo predictivo: estima si una tarea llegará a su fecha con el ritmo de sus reportes de avance.
// Funciones puras (sin base de datos) para poder probarlas y evaluarlas sobre el historial.

const fechaUTC = f => new Date(`${f}T12:00:00Z`);
const iso = d => d.toISOString().slice(0, 10);
const laborable = d => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
export const ddmm = f => `${f.slice(8, 10)}/${f.slice(5, 7)}`;

/** Días laborables (lunes a viernes) en el intervalo (desde, hasta]. Negativo si hasta < desde. */
export function laborables(desde, hasta) {
  if (hasta < desde) return -laborables(hasta, desde);
  let n = 0;
  for (const d = fechaUTC(desde); iso(d) < hasta;) { d.setUTCDate(d.getUTCDate() + 1); if (laborable(d)) n++; }
  return n;
}

/** Fecha que resulta de avanzar n días laborables desde `fecha`. */
export function sumarLaborables(fecha, n) {
  const d = fechaUTC(fecha);
  for (let k = 0; k < n;) { d.setUTCDate(d.getUTCDate() + 1); if (laborable(d)) k++; }
  return iso(d);
}

/** Un punto por día: el mayor avance reportado ese día, en orden cronológico. */
export function porDia(reportes) {
  const m = new Map();
  for (const r of reportes) m.set(r.fecha, Math.max(m.get(r.fecha) ?? 0, r.avance));
  return [...m].sort(([a], [b]) => (a < b ? -1 : 1)).map(([fecha, avance]) => ({ fecha, avance }));
}

const VENTANA = 6;   // días con reporte que definen el ritmo actual
const HOLGURA = 2;   // días laborables de margen por debajo de los cuales se avisa en ámbar
const MIN_ROJO = 3;  // días con reporte necesarios para marcar rojo; con menos, la estimación es preliminar (ámbar)

/**
 * Semáforo de una tarea.
 * entrada: { estado, fecha_entrega, reportes: [{fecha, avance}], hoy, factor? }
 * salida: { color: 'verde'|'ambar'|'rojo'|'gris'|'entregada', motivo, fecha_estimada, ritmo, margen }
 */
export function semaforo({ estado, fecha_entrega, reportes, hoy, factor = 1 }) {
  const base = { fecha_estimada: null, ritmo: null, margen: null };
  if (estado === 'entregada') return { ...base, color: 'entregada', motivo: 'Tarea entregada.' };
  if (fecha_entrega < hoy) return { ...base, color: 'rojo', motivo: `Venció el ${ddmm(fecha_entrega)} y sigue sin entregarse.` };
  const dias = porDia(reportes).filter(r => r.fecha <= hoy);
  if (dias.length < 2) return { ...base, color: 'gris', motivo: 'Sin datos suficientes: se necesitan reportes de al menos dos días para estimar.' };
  const ultimo = dias.at(-1);
  if (ultimo.avance >= 100) return { ...base, color: 'verde', motivo: 'Reportó 100 % de avance; falta marcarla como entregada.' };

  const ventana = dias.slice(-VENTANA), primero = ventana[0];
  const ritmo = (ultimo.avance - primero.avance) / Math.max(1, laborables(primero.fecha, ultimo.fecha));
  const estancada = dias.length >= 3 && dias.slice(-3).every(d => d.avance === ultimo.avance);
  const quedan = laborables(hoy, fecha_entrega);
  if (ritmo <= 0) {
    return { ...base, ritmo: 0, color: quedan <= 5 && dias.length >= MIN_ROJO ? 'rojo' : 'ambar',
      motivo: `Sin avance en los últimos reportes (sigue en ${ultimo.avance} %) y quedan ${quedan} días laborables.` };
  }
  const necesarios = Math.ceil(((100 - ultimo.avance) / ritmo) * factor);
  const fecha_estimada = sumarLaborables(hoy, necesarios);
  const margen = laborables(fecha_estimada, fecha_entrega);
  const preliminar = margen < 0 && dias.length < MIN_ROJO;
  const color = margen < 0 && !preliminar ? 'rojo' : margen <= HOLGURA || estancada || preliminar ? 'ambar' : 'verde';
  const ajuste = factor !== 1 ? ` Incluye el ajuste del historial del área (×${factor.toFixed(2)}).` : '';
  const quieto = (estancada ? ' El avance no cambia en los últimos tres reportes.' : '') + (preliminar ? ' Estimación preliminar: aún hay pocos reportes.' : '');
  const r1 = Math.round(ritmo * 10) / 10;
  return { fecha_estimada, ritmo: r1, margen, color,
    motivo: `Al ritmo de ${r1.toLocaleString('es-PE')} % por día laborable terminaría el ${ddmm(fecha_estimada)}; vence el ${ddmm(fecha_entrega)}.${ajuste}${quieto}` };
}

/**
 * Factor de realismo del área: compara, en tareas ya entregadas, lo que el ritmo a mitad de camino prometía
 * con lo que realmente tardaron. tareas: [{ reportes, fecha_entregada }]. Devuelve 1 si hay menos de 3 casos.
 */
export function factorHistorico(tareas) {
  const razones = [];
  for (const t of tareas) {
    const dias = porDia(t.reportes).filter(d => d.fecha <= t.fecha_entregada);
    if (dias.length < 3) continue;
    const mitad = dias.find(d => d.avance >= 50 && d.avance < 100);
    if (!mitad || mitad === dias[0]) continue;
    const ritmo = (mitad.avance - dias[0].avance) / Math.max(1, laborables(dias[0].fecha, mitad.fecha));
    if (ritmo <= 0) continue;
    const prometido = (100 - mitad.avance) / ritmo, real = laborables(mitad.fecha, t.fecha_entregada);
    if (prometido > 0 && real >= 0) razones.push(Math.max(real, 0.5) / prometido);
  }
  if (razones.length < 3) return 1;
  razones.sort((a, b) => a - b);
  const mediana = razones[Math.floor(razones.length / 2)];
  return Math.round(Math.min(2, Math.max(0.8, mediana)) * 100) / 100;
}

/**
 * Evalúa el semáforo con tareas ya terminadas: lo recalcula día por día con los reportes disponibles en cada momento.
 * tareas: [{ fecha_entrega, fecha_entregada, reportes }]. Una tarea se entregó tarde si fecha_entregada > fecha_entrega.
 */
export function evaluarSemaforo(tareas, factor = 1) {
  const r = { tardias: 0, anticipadas: 0, dias_anticipacion: [], puntuales: 0, falsas_alarmas: 0 };
  for (const t of tareas) {
    const dias = porDia(t.reportes).filter(d => d.fecha < t.fecha_entrega && d.fecha <= t.fecha_entregada);
    if (dias.length < 2) continue;
    let primerRojo = null;
    for (const d of dias) {
      const s = semaforo({ estado: 'en_curso', fecha_entrega: t.fecha_entrega, reportes: t.reportes.filter(x => x.fecha <= d.fecha), hoy: d.fecha, factor });
      if (s.color === 'rojo') { primerRojo = d.fecha; break; }
    }
    if (t.fecha_entregada > t.fecha_entrega) {
      r.tardias++;
      if (primerRojo) { r.anticipadas++; r.dias_anticipacion.push(laborables(primerRojo, t.fecha_entrega)); }
    } else {
      r.puntuales++;
      if (primerRojo) r.falsas_alarmas++;
    }
  }
  const prom = r.dias_anticipacion.length ? r.dias_anticipacion.reduce((a, b) => a + b, 0) / r.dias_anticipacion.length : null;
  return { ...r, anticipacion_media: prom === null ? null : Math.round(prom * 10) / 10,
    deteccion: r.tardias ? Math.round((r.anticipadas / r.tardias) * 100) : null,
    precision: r.anticipadas + r.falsas_alarmas ? Math.round((r.anticipadas / (r.anticipadas + r.falsas_alarmas)) * 100) : null };
}
