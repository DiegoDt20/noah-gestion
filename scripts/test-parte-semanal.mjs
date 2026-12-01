// Parte semanal: verificación de la redacción con IA (sin red), alcance por rol y contenido calculado de la semana.
// Requiere el servidor y la base de demostración activos. Crea datos temporales y los elimina al final.
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import { validarRedaccion } from '../lib/parte-ia.mjs';
import assert from 'node:assert/strict';
import pg from 'pg';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const lanza = (fn, m) => { assert.throws(fn, m); checks++; };

// ---------- Verificación de la redacción ----------
eq(validarRedaccion({ resumen: ' Bien. ', puntos: [{ texto: ' Logro ', reportes: [5, 5] }] }, [5, 6]), { resumen: 'Bien.', puntos: [{ texto: 'Logro', reportes: [5] }] }, 'Normaliza y quita duplicados');
eq(validarRedaccion({ resumen: 'Cifras', puntos: [{ texto: 'Solo cifras', reportes: [] }] }, []).puntos[0].reportes, [], 'Un punto puede no citar reportes');
lanza(() => validarRedaccion({ resumen: 'x', puntos: [{ texto: 'y', reportes: [7] }] }, [5]), 'Reporte inventado');
lanza(() => validarRedaccion({ resumen: '', puntos: [{ texto: 'y', reportes: [] }] }, []), 'Resumen vacío');
lanza(() => validarRedaccion({ resumen: 'x', puntos: [] }, []), 'Sin puntos');
lanza(() => validarRedaccion({ resumen: 'x'.repeat(1201), puntos: [{ texto: 'y', reportes: [] }] }, []), 'Resumen demasiado largo');
lanza(() => validarRedaccion(null, []), 'Respuesta nula');
lanza(() => validarRedaccion({ resumen: 'x', puntos: [{ texto: 'y', reportes: ['5'] }] }, [5]), 'Identificador que no es número');

// ---------- Punta a punta ----------
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const db = new pg.Client(configDBDesdeEntorno());
const CLAVE = process.env.DEMO_PASSWORD || 'Demo2026!';
let idp;
async function login(n) {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo: `${n}@noahtech.pe`, clave: CLAVE }) });
  assert.equal(r.status, 200, `Login ${n}`); return r.headers.get('set-cookie').split(';')[0];
}
try {
  await db.connect();
  const u = Object.fromEntries((await db.query("SELECT split_part(correo,'@',1) n, id_usuario FROM usuario WHERE correo LIKE '%@noahtech.pe'")).rows.map(r => [r.n, r.id_usuario]));
  const hoy = (await db.query("SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date::text h")).rows[0].h;
  const d = n => { const x = new Date(`${hoy}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const nombre = `Parte temporal ${Date.now().toString(36)}`;
  idp = (await db.query("INSERT INTO proyecto (id_area,id_jefe,nombre,fecha_inicio,fecha_entrega,estado) VALUES (3,$1,$2,$3,$4,'en_curso') RETURNING id_proyecto", [u.jefe, nombre, d(-20), d(30)])).rows[0].id_proyecto;
  await db.query("INSERT INTO proyecto_miembro VALUES ($1,$2,'Jefe de proyecto'),($1,$3,'Desarrollo')", [idp, u.jefe, u.carlos]);
  const tarea = async (titulo, entrega, estado) => (await db.query("INSERT INTO tarea (id_proyecto,id_responsable,titulo,rol_asignado,fecha_entrega,estado,creado_en) VALUES ($1,$2,$3,'Desarrollo',$4,$5,$6) RETURNING id_tarea", [idp, u.carlos, titulo, entrega, estado, d(-15)])).rows[0].id_tarea;
  const rep = (id, dia, av, txt = 'Avance de prueba') => db.query("INSERT INTO reporte_avance (id_tarea,id_usuario,momento,contenido,porcentaje_avance,fecha_hora,fecha_reporte) VALUES ($1,$2,'fin_dia',$3,$4,$5::date + time '17:30',$5)", [id, u.carlos, txt, av, dia]);
  const hecha = await tarea('Entrega de la semana', d(2), 'entregada');
  await db.query("INSERT INTO historial_estado (id_tarea,id_usuario,estado_anterior,estado_nuevo,fecha_hora) VALUES ($1,$2,'en_curso','entregada',$3::date + time '18:00')", [hecha, u.carlos, d(-1)]);
  const lenta = await tarea('Tarea lenta del parte', d(5), 'en_curso');
  await rep(lenta, d(-9), 5); await rep(lenta, d(-6), 8); await rep(lenta, d(-2), 11, 'Sigo con el análisis');
  const callada = await tarea('Tarea sin reportes', d(6), 'pendiente');
  const proxima = await tarea('Entrega próxima', d(3), 'en_curso');
  await rep(proxima, d(-4), 40); await rep(proxima, d(-2), 70); await rep(proxima, d(-1), 85);

  const jefe = await login('jefe'), gerencia = await login('gerencia'), carlos = await login('carlos'), admin = await login('admin');
  const pag = async ck => { const r = await fetch(base + '/parte-semanal', { headers: { cookie: ck }, redirect: 'manual' }); return { status: r.status, texto: await r.text() }; };
  const pj = await pag(jefe);
  eq(pj.status, 200, 'El jefe ve el parte');
  const seccion = pj.texto.slice(pj.texto.indexOf(nombre));
  ok(seccion.includes('Entrega de la semana'), 'Logros: tarea entregada en la semana');
  ok(seccion.includes('Tarea lenta del parte') && seccion.includes('Atrasará'), 'Riesgos: tarea en rojo con su motivo');
  ok(seccion.includes('Tarea sin reportes'), 'Tareas sin reportes en la semana');
  ok(seccion.includes('Entrega próxima'), 'Próximas entregas');
  ok(pj.texto.includes('Disponible cuando se active Claude') || pj.texto.includes('Redactar con IA'), 'Botón de redacción con IA');
  ok((await pag(gerencia)).texto.includes(nombre), 'Gerencia ve el parte');
  ok((await pag(admin)).texto.includes(nombre), 'El administrador ve el parte');
  ok([303, 307, 308].includes((await pag(carlos)).status), 'Un colaborador no entra al parte');
  const post = async (ck, body) => (await fetch(base + '/api/parte-semanal', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: ck }, body: JSON.stringify(body) })).status;
  eq(await post(carlos, { proyecto: idp }), 403, 'Redacción: colaborador');
  if (!process.env.ANTHROPIC_API_KEY) eq(await post(admin, { proyecto: idp }), 503, 'Redacción: el administrador también puede pedirla (sin clave: pendiente de activación)');
  eq(await post(jefe, { proyecto: idp, extra: 1 }), 400, 'Redacción: campos no válidos');
  eq(await post(jefe, { proyecto: 2147483647 }), 404, 'Redacción: proyecto inexistente');
  if (!process.env.ANTHROPIC_API_KEY) eq(await post(jefe, { proyecto: idp }), 503, 'Redacción sin clave de IA: pendiente de activación');
  console.log(`Parte semanal: ${checks} verificaciones correctas.`);
} finally {
  if (idp) await db.query('DELETE FROM proyecto WHERE id_proyecto=$1', [idp]).catch(() => {});
  await db.end();
}
