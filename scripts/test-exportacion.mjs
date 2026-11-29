// RF-16: la exportación CSV respeta permisos, alcance por rol y filtros, y neutraliza fórmulas.
// Requiere servidor y base de demostración activos. Crea datos temporales y los elimina al final.
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import assert from 'node:assert/strict';
import pg from 'pg';

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const db = new pg.Client(configDBDesdeEntorno());
const marca = `x${Date.now().toString(36)}`;
const CLAVE = 'Prueba-2026!', CLAVE_DEMO = process.env.DEMO_PASSWORD || 'Demo2026!';
const creados = { usuarios: [], proyectos: [] };
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

async function login(correo, clave) {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo, clave }) });
  assert.equal(r.status, 200, `Acceso ${correo}`);
  return r.headers.get('set-cookie').split(';')[0];
}
async function exportar(cookie, params = {}) {
  const r = await fetch(`${base}/api/reportes/exportar?${new URLSearchParams(params)}`, { headers: cookie ? { cookie } : {} });
  return { status: r.status, headers: r.headers, texto: new TextDecoder('utf-8', { ignoreBOM: true }).decode(await r.arrayBuffer()) };
}
// Analizador CSV mínimo (comillas dobles, CRLF y saltos de línea dentro de celdas).
function csv(texto) {
  const filas = []; let fila = [], celda = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) { if (c === '"' && texto[i + 1] === '"') { celda += '"'; i++; } else if (c === '"') comillas = false; else celda += c; }
    else if (c === '"') comillas = true;
    else if (c === ',') { fila.push(celda); celda = ''; }
    else if (c === '\r' && texto[i + 1] === '\n') { fila.push(celda); filas.push(fila); fila = []; celda = ''; i++; }
    else celda += c;
  }
  return filas;
}

try {
  await db.connect();
  const admin = await login('admin@noahtech.pe', CLAVE_DEMO);
  const gerencia = await login('gerencia@noahtech.pe', CLAVE_DEMO);
  const crear = async (n, id_rol) => {
    const r = await fetch(base + '/api/usuarios', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: admin }, body: JSON.stringify({ nombres: `Exp ${n}`, apellidos: marca, correo: `${n}.${marca}@prueba.local`, clave: CLAVE, id_rol, id_area: 3 }) });
    const id = (await r.json()).id_usuario; creados.usuarios.push(id); return id;
  };
  const ids = { jefeA: await crear('jefea', 2), jefeB: await crear('jefeb', 2), colab: await crear('colab', 3) };
  const s = { jefeA: await login(`jefea.${marca}@prueba.local`, CLAVE), jefeB: await login(`jefeb.${marca}@prueba.local`, CLAVE), colab: await login(`colab.${marca}@prueba.local`, CLAVE) };

  const proyecto = async (jefe, nombre) => {
    const id = (await db.query("INSERT INTO proyecto(id_area,id_jefe,nombre,fecha_inicio,fecha_entrega) VALUES(3,$1,$2,'2026-01-01','2027-12-31') RETURNING id_proyecto", [jefe, nombre])).rows[0].id_proyecto;
    creados.proyectos.push(id);
    await db.query("INSERT INTO proyecto_miembro VALUES($1,$2,'Jefe de proyecto'),($1,$3,'Dev')", [id, jefe, ids.colab]);
    return (await db.query("INSERT INTO tarea(id_proyecto,id_responsable,titulo,rol_asignado,fecha_entrega) VALUES($1,$2,$3,'Dev','2027-01-31') RETURNING id_tarea", [id, ids.colab, `Tarea ${nombre}`])).rows[0].id_tarea && id;
  };
  const PA = await proyecto(ids.jefeA, `Exportación A ${marca}`), PB = await proyecto(ids.jefeB, `Exportación B ${marca}`);
  const tarea = async p => (await db.query('SELECT id_tarea FROM tarea WHERE id_proyecto=$1', [p])).rows[0].id_tarea;
  const TA = await tarea(PA), TB = await tarea(PB);
  const peligrosos = ['=HYPERLINK("http://ejemplo.invalid","clic")', '+SUMA(1;2)', '-2+3', '@CMD', '  =1+1', 'Texto con "comillas", comas\ny salto de línea; ñandú'];
  let d = 1;
  for (const [i, contenido] of peligrosos.entries())
    await db.query("INSERT INTO reporte_avance(id_tarea,id_usuario,momento,contenido,porcentaje_avance,fecha_reporte,fecha_hora) VALUES($1,$2,'cada_3_dias',$3,$4,$5::date,$5::date + time '10:00')", [TA, ids.colab, contenido, 10 + i, `2026-06-${String(d++).padStart(2, '0')}`]);
  await db.query("INSERT INTO reporte_avance(id_tarea,id_usuario,momento,contenido,porcentaje_avance,fecha_reporte,fecha_hora) VALUES($1,$2,'inicio_dia','Reporte del proyecto B',50,'2026-06-20','2026-06-20 09:00')", [TB, ids.colab]);
  await db.query("INSERT INTO reporte_avance(id_tarea,id_usuario,momento,contenido,porcentaje_avance,fecha_reporte,fecha_hora) VALUES($1,$2,'inicio_dia','Inicio en julio',60,'2026-07-02','2026-07-02 09:00')", [TA, ids.colab]);

  // Permisos
  eq((await exportar(null)).status, 401, 'Sin sesión');
  eq((await exportar(s.colab)).status, 403, 'El colaborador no exporta');
  eq((await exportar(admin)).status, 403, 'El administrador no exporta reportes (solo gerencia y jefes)');
  eq((await exportar(gerencia, { proyecto: 'abc' })).status, 400, 'Filtro no numérico');
  eq((await exportar(gerencia, { desconocido: '1' })).status, 400, 'Filtro no admitido');
  eq((await exportar(gerencia, { desde: '2026-07-01', hasta: '2026-06-01' })).status, 400, 'Rango de fechas invertido');
  eq((await exportar(gerencia, { q: 'x'.repeat(151) })).status, 400, 'Búsqueda demasiado larga');

  // Formato
  const r = await exportar(gerencia, { proyecto: String(PA) });
  eq(r.status, 200, 'Gerencia exporta');
  ok(r.headers.get('content-type').startsWith('text/csv'), 'Tipo CSV');
  ok(/attachment; filename=/.test(r.headers.get('content-disposition')), 'Se descarga como archivo');
  ok(/no-store/.test(r.headers.get('cache-control')), 'Sin caché compartida');
  ok(r.texto.startsWith('﻿'), 'BOM para Excel');
  const filas = csv(r.texto.slice(1));
  eq(filas[0], ['Fecha', 'Hora', 'Proyecto', 'Tarea', 'Autor', 'Tipo', 'Avance (%)', 'Detalle'], 'Encabezados');
  eq(filas.length - 1, peligrosos.length + 1, 'Solo los reportes del proyecto filtrado');
  ok(filas.slice(1).every(f => f[2] === `Exportación A ${marca}`), 'Ninguna fila de otro proyecto');
  const detalles = filas.slice(1).map(f => f[7]);
  for (const p of peligrosos.slice(0, 5)) ok(detalles.includes("'" + p), `Fórmula neutralizada: ${p.trim()}`);
  ok(detalles.includes(peligrosos[5]), 'Comillas, comas, saltos de línea y tildes se conservan');

  // Filtros
  const junio = csv((await exportar(gerencia, { proyecto: String(PA), desde: '2026-06-01', hasta: '2026-06-30' })).texto.slice(1));
  eq(junio.length - 1, peligrosos.length, 'Filtro por fechas');
  const inicio = csv((await exportar(gerencia, { proyecto: String(PA), tipo: 'inicio_dia' })).texto.slice(1));
  eq(inicio.slice(1).map(f => f[7]), ['Inicio en julio'], 'Filtro por tipo');
  const busqueda = csv((await exportar(gerencia, { proyecto: String(PA), q: 'ñandú' })).texto.slice(1));
  eq(busqueda.length - 1, 1, 'Filtro por búsqueda');
  const antiguos = csv((await exportar(gerencia, { proyecto: String(PA), orden: 'antiguos' })).texto.slice(1));
  eq(antiguos[1][0] <= antiguos.at(-1)[0], true, 'Orden ascendente');
  const api = await (await fetch(`${base}/api/reportes?proyecto=${PA}`, { headers: { cookie: gerencia } })).json();
  eq(api.total, filas.length - 1, 'La exportación coincide con la consulta en pantalla');

  // Alcance por rol
  const deA = csv((await exportar(s.jefeA)).texto.slice(1)).slice(1);
  ok(deA.length === peligrosos.length + 1 && deA.every(f => f[2] === `Exportación A ${marca}`), 'El jefe A solo exporta su proyecto');
  const ajeno = await exportar(s.jefeB, { proyecto: String(PA) });
  ok(ajeno.status !== 200 || csv(ajeno.texto.slice(1)).length === 1, 'El jefe B no obtiene reportes del proyecto A');

  console.log(`Exportación: ${checks} verificaciones correctas (permisos, alcance, filtros, formato y fórmulas).`);
} finally {
  if (creados.proyectos.length) await db.query('DELETE FROM proyecto WHERE id_proyecto=ANY($1::int[])', [creados.proyectos]).catch(e => console.error(e.message));
  if (creados.usuarios.length) {
    await db.query('DELETE FROM recordatorio_lectura WHERE id_usuario=ANY($1::int[]) OR id_responsable=ANY($1::int[])', [creados.usuarios]).catch(() => {});
    await db.query('DELETE FROM usuario WHERE id_usuario=ANY($1::int[])', [creados.usuarios]).catch(e => console.error(e.message));
  }
  await db.end();
}
