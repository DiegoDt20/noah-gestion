// Semáforo predictivo: reglas de cálculo, factor del historial, evaluación y alerta «riesgo_atraso» de punta a punta.
// Requiere el servidor y la base de demostración activos. Crea datos temporales y los elimina al final.
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import { evaluarSemaforo, factorHistorico, laborables, porDia, semaforo, sumarLaborables } from '../lib/semaforo.mjs';
import assert from 'node:assert/strict';
import pg from 'pg';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

// ---------- Calendario laborable ----------
eq(laborables('2026-11-27', '2026-11-30'), 1, 'Viernes → lunes: 1 día laborable');
eq(laborables('2026-11-30', '2026-11-27'), -1, 'Intervalo invertido');
eq(laborables('2026-11-23', '2026-11-27'), 4, 'Lunes → viernes');
eq(sumarLaborables('2026-11-27', 1), '2026-11-30', 'Sumar salta el fin de semana');
eq(sumarLaborables('2026-11-23', 0), '2026-11-23', 'Sumar cero');
eq(porDia([{ fecha: '2026-11-24', avance: 20 }, { fecha: '2026-11-23', avance: 10 }, { fecha: '2026-11-24', avance: 30 }]), [{ fecha: '2026-11-23', avance: 10 }, { fecha: '2026-11-24', avance: 30 }], 'Mayor avance por día, en orden');

// ---------- Reglas ----------
const base = { estado: 'en_curso', hoy: '2026-11-27' };
const lineal = [{ fecha: '2026-11-23', avance: 0 }, { fecha: '2026-11-27', avance: 50 }]; // 12,5 % por día laborable → faltan 4 días
eq(semaforo({ ...base, estado: 'entregada', fecha_entrega: '2026-12-31', reportes: [] }).color, 'entregada', 'Entregada');
eq(semaforo({ ...base, fecha_entrega: '2026-11-26', reportes: lineal }).color, 'rojo', 'Vencida');
ok(semaforo({ ...base, fecha_entrega: '2026-11-26', reportes: lineal }).motivo.startsWith('Venció'), 'Motivo de vencida');
eq(semaforo({ ...base, fecha_entrega: '2026-12-31', reportes: [lineal[1]] }).color, 'gris', 'Un solo día de reporte: sin datos');
eq(semaforo({ ...base, fecha_entrega: '2026-12-31', reportes: [] }).color, 'gris', 'Sin reportes');
const v = semaforo({ ...base, fecha_entrega: '2026-12-31', reportes: lineal });
eq([v.color, v.ritmo, v.fecha_estimada], ['verde', 12.5, '2026-12-03'], 'Ritmo y fecha estimada');
ok(v.motivo.includes('03/12') && v.motivo.includes('31/12'), 'El motivo explica el cálculo');
eq(semaforo({ ...base, fecha_entrega: '2026-12-01', reportes: lineal }).color, 'ambar', 'Con dos días de reporte la alerta es preliminar');
ok(semaforo({ ...base, fecha_entrega: '2026-12-01', reportes: lineal }).motivo.includes('preliminar'), 'Motivo de estimación preliminar');
const tresDias = [{ fecha: '2026-11-23', avance: 0 }, { fecha: '2026-11-25', avance: 25 }, { fecha: '2026-11-27', avance: 50 }];
eq(semaforo({ ...base, fecha_entrega: '2026-12-01', reportes: tresDias }).color, 'rojo', 'Con tres días: terminaría después de su fecha');
eq(semaforo({ ...base, fecha_entrega: '2026-12-03', reportes: lineal }).color, 'ambar', 'Margen cero: ámbar');
eq(semaforo({ ...base, fecha_entrega: '2026-12-07', reportes: lineal }).color, 'ambar', 'Margen de 2 días: ámbar');
eq(semaforo({ ...base, fecha_entrega: '2026-12-08', reportes: lineal }).color, 'verde', 'Margen de 3 días: verde');
eq(semaforo({ ...base, fecha_entrega: '2026-12-31', reportes: [...lineal, { fecha: '2026-11-28', avance: 100 }], hoy: '2026-11-28' }).color, 'verde', '100 % reportado');
const quieta = [{ fecha: '2026-11-19', avance: 10 }, { fecha: '2026-11-24', avance: 40 }, { fecha: '2026-11-25', avance: 40 }, { fecha: '2026-11-26', avance: 40 }];
const q = semaforo({ ...base, fecha_entrega: '2026-12-31', reportes: quieta });
eq(q.color, 'ambar', 'Estancada: ámbar aunque llegue');
ok(q.motivo.includes('no cambia'), 'Motivo de estancada');
const sinAvance = [{ fecha: '2026-11-24', avance: 30 }, { fecha: '2026-11-26', avance: 30 }];
eq(semaforo({ ...base, fecha_entrega: '2026-12-02', reportes: sinAvance }).color, 'ambar', 'Sin avance, fecha cercana, pocos datos');
eq(semaforo({ ...base, fecha_entrega: '2026-12-02', reportes: [{ fecha: '2026-11-20', avance: 30 }, ...sinAvance] }).color, 'rojo', 'Sin avance y fecha cercana');
eq(semaforo({ ...base, fecha_entrega: '2026-12-31', reportes: sinAvance }).color, 'ambar', 'Sin avance y fecha lejana');
eq(semaforo({ ...base, fecha_entrega: '2026-12-04', reportes: lineal }).color, 'ambar', 'Sin ajuste del historial');
eq(semaforo({ ...base, fecha_entrega: '2026-12-04', reportes: tresDias, factor: 1.5 }).color, 'rojo', 'Con ajuste del historial (×1,5)');
eq(semaforo({ ...base, fecha_entrega: '2026-12-04', reportes: tresDias }).color, 'ambar', 'El mismo caso sin ajuste');
ok(semaforo({ ...base, fecha_entrega: '2026-12-31', reportes: lineal, factor: 1.5 }).motivo.includes('×1.50'), 'El motivo menciona el ajuste');
eq(semaforo({ ...base, fecha_entrega: '2026-12-31', reportes: [...lineal, { fecha: '2026-11-30', avance: 90 }] }).fecha_estimada, '2026-12-03', 'Ignora reportes posteriores a hoy');

// ---------- Factor del historial y evaluación ----------
// Cada tarea prometía terminar en 2 días a mitad de camino y tardó 3: razón 1,5.
const caso = (ini, mitad, fin) => ({ reportes: [{ fecha: ini, avance: 0 }, { fecha: mitad, avance: 50 }], fecha_entregada: fin });
eq(factorHistorico([caso('2026-11-02', '2026-11-04', '2026-11-09')]), 1, 'Menos de 3 casos: sin ajuste');
const tres = [caso('2026-11-02', '2026-11-04', '2026-11-09'), caso('2026-11-09', '2026-11-11', '2026-11-16'), caso('2026-11-16', '2026-11-18', '2026-11-23')].map(c => ({ ...c, reportes: [...c.reportes, { fecha: c.fecha_entregada, avance: 100 }] }));
eq(factorHistorico(tres), 1.5, 'Factor = mediana de lo real frente a lo prometido');
const tarde = { fecha_entrega: '2026-11-13', fecha_entregada: '2026-11-20', reportes: [{ fecha: '2026-11-02', avance: 0 }, { fecha: '2026-11-03', avance: 5 }, { fecha: '2026-11-04', avance: 10 }, { fecha: '2026-11-20', avance: 100 }] }; // rojo desde el 3.er día con reporte (04/11)
const puntual = { fecha_entrega: '2026-11-13', fecha_entregada: '2026-11-12', reportes: [{ fecha: '2026-11-02', avance: 0 }, { fecha: '2026-11-04', avance: 30 }, { fecha: '2026-11-09', avance: 70 }, { fecha: '2026-11-12', avance: 100 }] };
const ev = evaluarSemaforo([tarde, puntual]);
eq([ev.tardias, ev.anticipadas, ev.puntuales, ev.falsas_alarmas, ev.deteccion, ev.precision], [1, 1, 1, 0, 100, 100], 'Evaluación: detecta la tardía sin falsas alarmas');
eq(ev.anticipacion_media, 7, 'Anticipación en días laborables');

// ---------- Punta a punta: alerta «riesgo_atraso» ----------
const urlBase = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const db = new pg.Client(configDBDesdeEntorno());
const CLAVE = process.env.DEMO_PASSWORD || 'Demo2026!';
let idp;
async function login(correo) {
  const r = await fetch(urlBase + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo, clave: CLAVE }) });
  assert.equal(r.status, 200, `Login ${correo}`); return r.headers.get('set-cookie').split(';')[0];
}
const get = async (cookie, ruta) => { const r = await fetch(urlBase + ruta, { headers: { cookie } }); return { status: r.status, texto: await r.text() }; };
try {
  await db.connect();
  const u = Object.fromEntries((await db.query("SELECT split_part(correo,'@',1) n, id_usuario FROM usuario WHERE correo IN ('jefe@noahtech.pe','carlos@noahtech.pe')")).rows.map(r => [r.n, r.id_usuario]));
  const hoy = (await db.query("SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date::text h")).rows[0].h;
  const d = n => { const x = new Date(`${hoy}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  idp = (await db.query("INSERT INTO proyecto (id_area,id_jefe,nombre,fecha_inicio,fecha_entrega) VALUES (3,$1,'Prueba temporal semáforo',$2,$3) RETURNING id_proyecto", [u.jefe, d(-20), d(30)])).rows[0].id_proyecto;
  await db.query("INSERT INTO proyecto_miembro VALUES ($1,$2,'Jefe de proyecto'),($1,$3,'Desarrollo')", [idp, u.jefe, u.carlos]);
  const tarea = async (titulo, entrega, reportes) => {
    const id = (await db.query("INSERT INTO tarea (id_proyecto,id_responsable,titulo,rol_asignado,fecha_entrega,estado,creado_en) VALUES ($1,$2,$3,'Desarrollo',$4,'en_curso',$5) RETURNING id_tarea", [idp, u.carlos, titulo, entrega, d(-15)])).rows[0].id_tarea;
    for (const [dia, av] of reportes) await db.query("INSERT INTO reporte_avance (id_tarea,id_usuario,momento,contenido,porcentaje_avance,fecha_hora,fecha_reporte) VALUES ($1,$2,'fin_dia','Avance de prueba',$3,$4::date + time '17:30',$4)", [id, u.carlos, av, dia]);
    return id;
  };
  const lenta = await tarea('Tarea lenta', d(10), [[d(-8), 8], [d(-6), 10], [d(-1), 14]]);   // ~1 % por día: no llega
  const buena = await tarea('Tarea al día', d(25), [[d(-6), 10], [d(-1), 60]]);  // ritmo alto: llega
  const vencida = await tarea('Tarea vencida', d(-1), [[d(-6), 10], [d(-2), 20]]); // ya tiene su alerta propia
  const jefe = await login('jefe@noahtech.pe'), carlos = await login('carlos@noahtech.pe');

  const al = JSON.parse((await get(jefe, `/api/alertas?proyecto=${idp}&estado=todas`)).texto);
  const tipos = id => al.alertas.filter(a => a.id_tarea === id).map(a => a.tipo).sort();
  eq(tipos(lenta), ['riesgo_atraso'], 'La tarea lenta recibe aviso anticipado');
  eq(tipos(buena), [], 'La tarea al día no recibe avisos');
  eq(tipos(vencida), ['tarea_vencida'], 'La vencida conserva su alerta propia, sin aviso de riesgo');
  ok(al.alertas.find(a => a.id_tarea === lenta).mensaje.startsWith('Riesgo de atraso. Al ritmo de'), 'El aviso explica el cálculo');
  eq(al.por_tipo.riesgo_atraso, 1, 'Conteo por tipo');

  const pag = (await get(jefe, `/proyectos/${idp}`)).texto;
  ok(pag.includes('Atrasará') && pag.includes('A tiempo') && pag.includes('Vencida'), 'La página del proyecto muestra el semáforo');
  ok(pag.includes('Avisos anticipados'), 'Indicador de avisos anticipados');
  ok((await get(carlos, '/mis-tareas')).texto.includes('Atrasará'), 'Mis tareas muestra el semáforo');

  // Si el ritmo mejora, el aviso se resuelve solo.
  await db.query("INSERT INTO reporte_avance (id_tarea,id_usuario,momento,contenido,porcentaje_avance,fecha_hora,fecha_reporte) VALUES ($1,$2,'fin_dia','Gran avance',95,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima'),$3)", [lenta, u.carlos, hoy]);
  await get(jefe, `/api/alertas?proyecto=${idp}`);
  const r = (await db.query("SELECT vigente, estado FROM alerta WHERE id_tarea=$1 AND tipo='riesgo_atraso'", [lenta])).rows[0];
  eq([r.vigente, r.estado], [false, 'resuelta'], 'El aviso se resuelve al mejorar el ritmo');
  console.log(`Semáforo predictivo: ${checks} verificaciones correctas.`);
} finally {
  if (idp) await db.query('DELETE FROM proyecto WHERE id_proyecto=$1', [idp]).catch(() => {});
  await db.end();
}
