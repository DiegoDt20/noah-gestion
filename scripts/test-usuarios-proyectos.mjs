// Puntos 1 y 2 del plan: usuarios, roles, sesiones, permisos y flujo completo de proyectos y tareas.
// Requiere el servidor y una base de demostración activos. Crea usuarios y proyectos temporales y los elimina al final.
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import assert from 'node:assert/strict';
import pg from 'pg';

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const db = new pg.Client(configDBDesdeEntorno());
const marca = `t${Date.now().toString(36)}`;
const CLAVE = 'Prueba-2026!', CLAVE_DEMO = process.env.DEMO_PASSWORD || 'Demo2026!';
const creados = { usuarios: [], proyectos: [] };
let checks = 0;

const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
async function api(cookie, ruta, body, method = body === undefined ? 'GET' : 'POST') {
  const r = await fetch(base + ruta, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
  const texto = await r.text();
  let data; try { data = JSON.parse(texto); } catch { data = texto; }
  return { status: r.status, data, location: r.headers.get('location'), cookie: r.headers.get('set-cookie') };
}
const st = (r, esperado, msg) => { assert.equal(r.status, esperado, `${msg}: ${typeof r.data === 'string' ? r.data.slice(0, 120) : JSON.stringify(r.data)}`); checks++; return r; };
async function login(correo, clave = CLAVE) {
  const r = await api(null, '/api/auth/login', { correo, clave });
  return { status: r.status, cookie: r.cookie?.split(';')[0] };
}
const correo = n => `${n}.${marca}@prueba.local`;

try {
  await db.connect();
  const admin = (await login('admin@noahtech.pe', CLAVE_DEMO)).cookie;
  ok(admin, 'Acceso del administrador demo');

  // ---------- 1. Usuarios: creación y validación ----------
  st(await api(null, '/api/usuarios', {}), 401, 'Crear usuario sin sesión');
  const nuevo = (n, id_rol, extra = {}) => ({ nombres: `Prueba ${n}`, apellidos: marca, correo: correo(n), clave: CLAVE, id_rol, id_area: 3, ...extra });
  st(await api(admin, '/api/usuarios', '[1]'), 400, 'Cuerpo que no es objeto');
  st(await api(admin, '/api/usuarios', { nombres: 'X' }), 400, 'Campos incompletos');
  st(await api(admin, '/api/usuarios', nuevo('malo', 3, { correo: 'sin-arroba' })), 400, 'Correo inválido');
  st(await api(admin, '/api/usuarios', nuevo('malo', 3, { clave: 'corta' })), 400, 'Contraseña corta');
  st(await api(admin, '/api/usuarios', nuevo('malo', 99)), 400, 'Rol inexistente');
  st(await api(admin, '/api/usuarios', nuevo('malo', 'abc')), 400, 'Rol no numérico');
  st(await api(admin, '/api/usuarios', nuevo('malo', 3, { id_area: 999 })), 400, 'Área inexistente');
  st(await api(admin, '/api/usuarios', nuevo('malo', 3, { nombres: 'x'.repeat(81) })), 400, 'Nombre demasiado largo');
  st(await api(admin, '/api/usuarios', nuevo('malo', 3, { nombres: { a: 1 } })), 400, 'Nombre que no es texto');

  const ids = {};
  for (const [n, rol] of [['jefe', 2], ['jefe2', 2], ['ana', 3], ['beto', 3], ['caro', 3], ['gere', 1], ['admin2', 4]]) {
    const r = st(await api(admin, '/api/usuarios', nuevo(n, rol, n === 'ana' ? { correo: correo(n).toUpperCase() } : {})), 201, `Crear ${n}`);
    ids[n] = r.data.id_usuario; creados.usuarios.push(r.data.id_usuario);
  }
  eq((await db.query('SELECT correo FROM usuario WHERE id_usuario=$1', [ids.ana])).rows[0].correo, correo('ana'), 'Correo guardado en minúsculas');
  st(await api(admin, '/api/usuarios', nuevo('ana', 3, { correo: correo('ana').toUpperCase() })), 409, 'Correo duplicado sin distinguir mayúsculas');

  const s = {};
  for (const n of Object.keys(ids)) { const l = await login(correo(n)); eq(l.status, 200, `Acceso de ${n}`); s[n] = l.cookie; }

  // ---------- 1. Edición ----------
  st(await api(admin, `/api/usuarios/${ids.caro}`, { nombres: 'Carolina', apellidos: `Editada ${marca}` }, 'PATCH'), 200, 'Editar nombres');
  eq((await db.query('SELECT nombres FROM usuario WHERE id_usuario=$1', [ids.caro])).rows[0].nombres, 'Carolina', 'Nombre actualizado');
  st(await api(admin, `/api/usuarios/${ids.caro}`, { correo: correo('ana') }, 'PATCH'), 409, 'Editar a un correo existente');
  st(await api(admin, `/api/usuarios/${ids.caro}`, { correo: 'no-valido' }, 'PATCH'), 400, 'Editar con correo inválido');
  st(await api(admin, `/api/usuarios/${ids.caro}`, { nombres: '  ' }, 'PATCH'), 400, 'Editar con nombre vacío');
  st(await api(admin, `/api/usuarios/${ids.caro}`, { activo: 'no' }, 'PATCH'), 400, 'Estado activo no booleano');
  st(await api(admin, `/api/usuarios/${ids.caro}`, {}, 'PATCH'), 400, 'Edición sin cambios');
  st(await api(admin, '/api/usuarios/abc', { nombres: 'X' }, 'PATCH'), 404, 'Identificador no numérico');
  st(await api(admin, '/api/usuarios/99999999999', { nombres: 'X' }, 'PATCH'), 404, 'Identificador fuera de rango');
  st(await api(admin, '/api/usuarios/2147483000', { nombres: 'X' }, 'PATCH'), 404, 'Usuario inexistente');
  st(await api(s.admin2, `/api/usuarios/${ids.admin2}`, { activo: false }, 'PATCH'), 400, 'Un administrador no se desactiva a sí mismo');
  st(await api(s.admin2, `/api/usuarios/${ids.admin2}`, { id_rol: 3 }, 'PATCH'), 400, 'Un administrador no se quita el rol');
  // Cambiar solo el nombre no cierra la sesión.
  st(await api(s.caro, '/api/tareas'), 200, 'Editar datos no revoca la sesión');

  // ---------- 1. Acceso por rol ----------
  for (const n of ['jefe', 'ana', 'gere']) {
    st(await api(s[n], '/api/usuarios'), 403, `${n} no lista usuarios`);
    st(await api(s[n], `/api/usuarios/${ids.caro}`, { nombres: 'X' }, 'PATCH'), 403, `${n} no edita usuarios`);
    const pagina = await api(s[n], '/usuarios');
    ok([307, 308].includes(pagina.status) && new URL(pagina.location, base).pathname === '/', `${n} es redirigido fuera de /usuarios`);
  }
  st(await api(s.admin2, '/api/usuarios'), 200, 'Administrador lista usuarios');
  const misTareasGerencia = await api(s.gere, '/mis-tareas');
  ok([307, 308].includes(misTareasGerencia.status), 'Gerencia no tiene "Mis tareas"');
  const proyectoBase = { nombre: `Proyecto ${marca}`, descripcion: 'Flujo completo de prueba', fecha_inicio: '2026-11-01', fecha_entrega: '2027-03-31' };
  st(await api(s.ana, '/api/proyectos', proyectoBase), 403, 'Colaborador no registra proyectos');
  st(await api(s.gere, '/api/proyectos', proyectoBase), 403, 'Gerencia no registra proyectos');

  // ---------- 2. Proyectos ----------
  st(await api(s.jefe, '/api/proyectos', { ...proyectoBase, fecha_entrega: '2026-10-01' }), 400, 'Entrega anterior al inicio');
  st(await api(s.jefe, '/api/proyectos', { ...proyectoBase, fecha_inicio: '2026-13-40' }), 400, 'Fecha inválida');
  st(await api(s.jefe, '/api/proyectos', { ...proyectoBase, nombre: 'x'.repeat(121) }), 400, 'Nombre de proyecto demasiado largo');
  st(await api(admin, '/api/proyectos', proyectoBase), 400, 'Administrador debe indicar el jefe');
  st(await api(admin, '/api/proyectos', { ...proyectoBase, id_jefe: ids.ana }), 400, 'El jefe debe tener rol de jefe de área');
  const P1 = st(await api(s.jefe, '/api/proyectos', proyectoBase), 201, 'Jefe registra proyecto').data.id_proyecto;
  const P2 = st(await api(admin, '/api/proyectos', { ...proyectoBase, nombre: `Otro ${marca}`, id_jefe: ids.jefe2 }), 201, 'Administrador registra proyecto para otro jefe').data.id_proyecto;
  creados.proyectos.push(P1, P2);
  eq((await db.query("SELECT rol_en_proyecto FROM proyecto_miembro WHERE id_proyecto=$1 AND id_usuario=$2", [P1, ids.jefe])).rows[0]?.rol_en_proyecto, 'Jefe de proyecto', 'El jefe queda como integrante');

  // Integrantes
  st(await api(s.jefe2, `/api/proyectos/${P1}/miembros`, { id_usuario: ids.ana, rol_en_proyecto: 'Dev' }), 403, 'Otro jefe no asigna integrantes');
  st(await api(s.jefe, `/api/proyectos/${P1}/miembros`, { id_usuario: ids.gere, rol_en_proyecto: 'Dev' }), 400, 'Solo colaboradores como integrantes');
  st(await api(s.jefe, `/api/proyectos/${P1}/miembros`, { id_usuario: ids.ana }), 400, 'Falta el rol en el proyecto');
  st(await api(s.jefe, `/api/proyectos/abc/miembros`, { id_usuario: ids.ana, rol_en_proyecto: 'Dev' }), 404, 'Proyecto no numérico');
  st(await api(s.jefe, `/api/proyectos/${P1}/miembros`, { id_usuario: ids.ana, rol_en_proyecto: 'Desarrolladora' }), 201, 'Asignar a Ana');
  st(await api(s.jefe, `/api/proyectos/${P1}/miembros`, { id_usuario: ids.beto, rol_en_proyecto: 'Analista' }), 201, 'Asignar a Beto');
  st(await api(s.jefe2, `/api/proyectos/${P2}/miembros`, { id_usuario: ids.caro, rol_en_proyecto: 'QA' }), 201, 'Asignar a Caro en otro proyecto');

  // Tareas
  const tarea = (titulo, id_responsable, fecha_entrega = '2026-12-15') => ({ titulo, descripcion: 'Descripción', id_responsable, rol_asignado: 'Desarrollo', fecha_entrega });
  st(await api(s.ana, `/api/proyectos/${P1}/tareas`, tarea('X', ids.ana)), 403, 'Colaborador no crea tareas');
  st(await api(s.jefe, `/api/proyectos/${P1}/tareas`, tarea('X', ids.ana, '2027-05-01')), 400, 'Fecha fuera del plazo del proyecto');
  st(await api(s.jefe, `/api/proyectos/${P1}/tareas`, tarea('X', ids.caro)), 400, 'Responsable que no integra el proyecto');
  st(await api(s.jefe, `/api/proyectos/${P1}/tareas`, tarea('', ids.ana)), 400, 'Tarea sin título');
  st(await api(s.jefe, `/api/proyectos/${P1}/tareas`, tarea('x'.repeat(151), ids.ana)), 400, 'Título demasiado largo');
  const T1 = st(await api(s.jefe, `/api/proyectos/${P1}/tareas`, tarea('Diseñar base de datos', ids.ana)), 201, 'Crear T1').data.id_tarea;
  const T2 = st(await api(s.jefe, `/api/proyectos/${P1}/tareas`, tarea('Pantalla de login', ids.beto, '2026-12-20')), 201, 'Crear T2').data.id_tarea;
  const T3 = st(await api(s.jefe2, `/api/proyectos/${P2}/tareas`, tarea('Pruebas QA', ids.caro)), 201, 'Crear T3 en otro proyecto').data.id_tarea;

  // ---------- 1. Visibilidad del colaborador y del jefe ----------
  const proyectosAna = st(await api(s.ana, '/api/proyectos'), 200, 'Proyectos de Ana').data.map(p => p.id_proyecto);
  ok(proyectosAna.includes(P1) && !proyectosAna.includes(P2), 'Ana solo ve los proyectos donde participa');
  const tareasAna = st(await api(s.ana, '/api/tareas'), 200, 'Tareas de Ana').data.map(t => t.id_tarea);
  eq(tareasAna, [T1], 'Ana solo ve sus tareas');
  eq((await api(s.ana, `/proyectos/${P2}`)).status, 404, 'Ana no abre un proyecto ajeno');
  st(await api(s.ana, `/api/tareas/${T3}`), 404, 'Ana no consulta el historial de una tarea ajena');
  st(await api(s.ana, `/api/tareas/${T3}/reportes`), 404, 'Ana no lee reportes de otro proyecto');
  st(await api(s.ana, `/api/tareas/${T2}/estado`, { estado: 'en_curso' }, 'PATCH'), 403, 'Ana no cambia la tarea de Beto');
  const proyectosJefe2 = (await api(s.jefe2, '/api/proyectos')).data.map(p => p.id_proyecto);
  ok(proyectosJefe2.includes(P2) && !proyectosJefe2.includes(P1), 'Cada jefe ve solo sus proyectos');
  eq((await api(s.jefe2, `/proyectos/${P1}`)).status, 404, 'Otro jefe no abre el proyecto');
  st(await api(s.jefe2, `/api/proyectos/${P1}`, { nombre: 'X' }, 'PATCH'), 403, 'Otro jefe no edita el proyecto');
  const proyectosGerencia = (await api(s.gere, '/api/proyectos')).data.map(p => p.id_proyecto);
  ok(proyectosGerencia.includes(P1) && proyectosGerencia.includes(P2), 'Gerencia ve todos los proyectos');
  st(await api(s.gere, `/api/tareas/${T1}/estado`, { estado: 'en_curso' }, 'PATCH'), 403, 'Gerencia solo consulta');

  // ---------- 2. Estados, avance e historial ----------
  st(await api(s.ana, `/api/tareas/${T1}/estado`, { estado: 'terminada' }, 'PATCH'), 400, 'Estado inválido');
  st(await api(s.ana, `/api/tareas/${T1}/estado`, { estado: 'pendiente' }, 'PATCH'), 400, 'Mismo estado');
  st(await api(s.ana, `/api/tareas/${T1}/estado`, { estado: 'en_curso' }, 'PATCH'), 200, 'Ana inicia T1');
  st(await api(s.ana, `/api/tareas/${T1}/reportes`, { momento: 'inicio_dia', porcentaje_avance: 30, contenido: 'Modelo entidad-relación' }), 201, 'Ana registra reporte de inicio');
  st(await api(s.ana, `/api/tareas/${T1}/reportes`, { momento: 'inicio_dia', porcentaje_avance: 35, contenido: 'Duplicado' }), 409, 'Reporte de inicio duplicado');
  st(await api(s.ana, `/api/tareas/${T1}/estado`, { estado: 'entregada' }, 'PATCH'), 200, 'Ana entrega T1');
  const hist = (await db.query('SELECT id_usuario,estado_anterior,estado_nuevo FROM historial_estado WHERE id_tarea=$1 ORDER BY id_historial', [T1])).rows;
  eq(hist, [{ id_usuario: ids.ana, estado_anterior: 'pendiente', estado_nuevo: 'en_curso' }, { id_usuario: ids.ana, estado_anterior: 'en_curso', estado_nuevo: 'entregada' }], 'Historial de estados completo');
  const fila = (await api(s.jefe, '/api/proyectos')).data.find(p => p.id_proyecto === P1);
  eq([fila.total_tareas, fila.tareas_entregadas], [2, 1], 'Porcentaje de avance: 1 de 2 tareas');

  // ---------- 2. Reasignación, vencimiento y retiro de integrantes ----------
  st(await api(s.ana, `/api/tareas/${T2}`, { id_responsable: ids.ana }, 'PATCH'), 403, 'Colaborador no reasigna');
  st(await api(s.jefe2, `/api/tareas/${T2}`, { id_responsable: ids.ana }, 'PATCH'), 403, 'Otro jefe no reasigna');
  st(await api(s.jefe, `/api/tareas/${T2}`, { id_responsable: ids.caro }, 'PATCH'), 400, 'Reasignar a quien no integra el proyecto');
  st(await api(s.jefe, `/api/tareas/${T2}`, { fecha_entrega: '2027-06-01' }, 'PATCH'), 400, 'Nueva fecha fuera de plazo');
  st(await api(s.jefe, `/api/tareas/${T2}`, { id_responsable: ids.beto }, 'PATCH'), 400, 'Reasignar al mismo responsable no es un cambio');
  st(await api(s.jefe, `/api/proyectos/${P1}/miembros`, { id_usuario: ids.beto }, 'DELETE'), 409, 'No retirar a quien tiene tareas abiertas');
  st(await api(s.jefe, `/api/tareas/${T2}`, { id_responsable: ids.ana, fecha_entrega: '2026-12-28' }, 'PATCH'), 200, 'Reasignar T2 a Ana y mover la fecha');
  eq((await api(s.beto, '/api/tareas')).data.map(t => t.id_tarea), [], 'Beto ya no tiene T2');
  eq((await api(s.ana, '/api/tareas')).data.map(t => t.id_tarea).sort(), [T1, T2].sort(), 'Ana recibe T2');
  const cambios = st(await api(s.gere, `/api/tareas/${T2}`), 200, 'Gerencia consulta el historial de cambios').data;
  eq(cambios.map(c => [c.campo, c.valor_anterior, c.valor_nuevo]).sort(), [['fecha_entrega', '2026-12-20', '2026-12-28'], ['responsable', String(ids.beto), String(ids.ana)]], 'Historial de reasignación y fecha');
  st(await api(s.jefe, `/api/proyectos/${P1}/miembros`, { id_usuario: ids.jefe }, 'DELETE'), 409, 'El jefe no puede retirarse');
  st(await api(s.jefe, `/api/proyectos/${P1}/miembros`, { id_usuario: ids.beto }, 'DELETE'), 200, 'Retirar a Beto sin tareas abiertas');
  eq((await api(s.beto, `/proyectos/${P1}`)).status, 404, 'Beto pierde acceso al proyecto');

  // ---------- 2. Edición y cierre del proyecto ----------
  st(await api(s.jefe, `/api/proyectos/${P1}`, { fecha_entrega: '2026-12-01' }, 'PATCH'), 409, 'Acortar plazo dejando tareas fuera');
  st(await api(s.jefe, `/api/proyectos/${P1}`, { fecha_entrega: '2026-10-01' }, 'PATCH'), 400, 'Entrega anterior al inicio al editar');
  st(await api(s.jefe, `/api/proyectos/${P1}`, { nombre: `Proyecto editado ${marca}`, estado: 'en_curso' }, 'PATCH'), 200, 'Editar nombre y estado');
  st(await api(s.jefe, `/api/proyectos/${P1}`, { estado: 'entregada' }, 'PATCH'), 409, 'No cerrar con tareas abiertas');
  st(await api(s.ana, `/api/tareas/${T2}/estado`, { estado: 'entregada' }, 'PATCH'), 200, 'Ana entrega T2');
  st(await api(s.jefe, `/api/proyectos/${P1}`, { estado: 'entregada' }, 'PATCH'), 200, 'Cerrar el proyecto');
  st(await api(s.jefe, `/api/proyectos/${P1}/tareas`, tarea('Tarde', ids.ana)), 409, 'Proyecto cerrado no admite tareas');
  st(await api(s.ana, `/api/tareas/${T2}/estado`, { estado: 'en_curso' }, 'PATCH'), 409, 'Proyecto cerrado no admite cambios de estado');
  st(await api(s.jefe, `/api/tareas/${T2}`, { titulo: 'Cambio' }, 'PATCH'), 409, 'Proyecto cerrado no admite ediciones');
  st(await api(s.jefe, `/api/proyectos/${P1}`, { estado: 'en_curso' }, 'PATCH'), 200, 'Reabrir el proyecto');
  st(await api(s.jefe, `/api/proyectos/${P1}`, { id_jefe: ids.jefe2 }, 'PATCH'), 403, 'Solo el administrador cambia el jefe');
  st(await api(admin, `/api/proyectos/${P1}`, { id_jefe: ids.ana }, 'PATCH'), 400, 'El nuevo jefe debe ser jefe de área');
  st(await api(admin, `/api/proyectos/${P1}`, { id_jefe: ids.jefe2 }, 'PATCH'), 200, 'Administrador cambia el jefe');
  ok((await api(s.jefe2, '/api/proyectos')).data.some(p => p.id_proyecto === P1), 'El nuevo jefe ve el proyecto');
  st(await api(s.jefe, `/api/proyectos/${P1}`, { nombre: 'X' }, 'PATCH'), 403, 'El jefe anterior ya no lo gestiona');

  // ---------- 1. Revocación de sesiones ----------
  const copiaAna = s.ana;
  st(await api(admin, `/api/usuarios/${ids.ana}`, { activo: false }, 'PATCH'), 200, 'Desactivar a Ana');
  st(await api(copiaAna, '/api/tareas'), 401, 'Token de usuario desactivado rechazado en la API');
  const paginaInactiva = await api(copiaAna, '/');
  ok([307, 308].includes(paginaInactiva.status) && paginaInactiva.location.includes('/api/auth/salir'), 'Página redirige a la salida');
  const salida = await api(copiaAna, '/api/auth/salir');
  ok(salida.status === 307 && /token=;/.test(salida.cookie || '') && salida.location.includes('/login'), 'La salida borra la cookie y lleva al login');
  eq((await login(correo('ana'))).status, 401, 'Usuario desactivado no inicia sesión');
  st(await api(admin, `/api/usuarios/${ids.ana}`, { activo: true }, 'PATCH'), 200, 'Reactivar a Ana');
  const ana2 = await login(correo('ana')); eq(ana2.status, 200, 'Usuario reactivado inicia sesión');
  st(await api(copiaAna, '/api/tareas'), 401, 'El token anterior sigue revocado tras reactivar');

  st(await api(admin, `/api/usuarios/${ids.beto}`, { id_rol: 2 }, 'PATCH'), 200, 'Ascender a Beto a jefe');
  st(await api(s.beto, '/api/tareas'), 401, 'Cambio de rol revoca la sesión');
  const beto2 = await login(correo('beto'));
  st(await api(beto2.cookie, '/api/proyectos', { ...proyectoBase, nombre: `Beto ${marca}` }), 201, 'El nuevo rol aplica tras volver a entrar');
  creados.proyectos.push((await db.query('SELECT id_proyecto FROM proyecto WHERE nombre=$1', [`Beto ${marca}`])).rows[0].id_proyecto);

  st(await api(admin, `/api/usuarios/${ids.caro}`, { clave: 'Nueva-Clave-2026' }, 'PATCH'), 200, 'Restablecer contraseña');
  st(await api(s.caro, '/api/tareas'), 401, 'Restablecer la contraseña revoca la sesión');
  eq((await login(correo('caro'))).status, 401, 'La contraseña anterior ya no sirve');
  eq((await login(correo('caro'), 'Nueva-Clave-2026')).status, 200, 'La nueva contraseña funciona');

  const gere = s.gere;
  st(await api(gere, '/api/auth/logout', {}), 200, 'Cerrar sesión');
  st(await api(gere, '/api/proyectos'), 401, 'Una copia del token no sirve tras cerrar sesión');

  const [h, p, firma] = ana2.cookie.split('=')[1].split('.');
  st(await api(`token=${h}.${p}.${firma.slice(0, -2)}xx`, '/api/tareas'), 401, 'Token con firma alterada');
  const sinFirma = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  st(await api(`token=${sinFirma}.${p}.`, '/api/tareas'), 401, 'Token sin firma (alg none)');
  st(await api('token=basura', '/api/tareas'), 401, 'Token mal formado');

  // ---------- 1. Intentos repetidos ----------
  const intentos = [];
  for (let i = 0; i < 6; i++) intentos.push((await login(correo('jefe'), 'incorrecta-' + i)).status);
  eq(intentos, [401, 401, 401, 401, 401, 429], 'Bloqueo tras cinco intentos fallidos');
  eq((await login(correo('jefe'))).status, 429, 'Durante el bloqueo tampoco entra con la contraseña correcta');

  console.log(`Usuarios y proyectos: ${checks} verificaciones correctas (usuarios, roles, visibilidad, sesiones, proyectos, tareas, reasignación y cierre).`);
} finally {
  if (creados.proyectos.length) await db.query('DELETE FROM proyecto WHERE id_proyecto=ANY($1::int[])', [creados.proyectos]).catch(e => console.error('Limpieza de proyectos:', e.message));
  if (creados.usuarios.length) {
    await db.query('DELETE FROM recordatorio_lectura WHERE id_usuario=ANY($1::int[]) OR id_responsable=ANY($1::int[])', [creados.usuarios]).catch(() => {});
    await db.query('DELETE FROM usuario WHERE id_usuario=ANY($1::int[])', [creados.usuarios]).catch(e => console.error('Limpieza de usuarios:', e.message));
  }
  await db.end();
}
