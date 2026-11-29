// Vínculo con GitHub: funciones puras, usuario de GitHub, importación de un repositorio, vínculo tarea ↔ issue y permisos.
// No llama a GitHub: las comprobaciones de red se cortan antes por validación o permisos.
// Requiere el servidor y una base de demostración activos. Crea datos temporales y los elimina al final.
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import { commitsDesde, hitosDesde, issuesDesde, loginGithub, numeroIssue, prsDesde, responsableSugerido, sugerenciasGithub } from '../lib/github-datos.mjs';
import assert from 'node:assert/strict';
import pg from 'pg';

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const db = new pg.Client(configDBDesdeEntorno());
const marca = `g${Date.now().toString(36)}`;
const CLAVE = 'Prueba-2026!', CLAVE_DEMO = process.env.DEMO_PASSWORD || 'Demo2026!';
const REPO = `https://github.com/noah-prueba/${marca}`;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const lanza = (fn, m) => { assert.throws(fn, m); checks++; };

// ---------- Funciones puras ----------
eq(loginGithub(' @Ana-Torres '), 'Ana-Torres', 'Login con @ y espacios');
eq(loginGithub(''), null, 'Login vacío');
for (const malo of ['-ana', 'ana-', 'a--b', 'a_b', 'x'.repeat(40), 5]) lanza(() => loginGithub(malo), `Login inválido ${malo}`);
eq(numeroIssue('#12'), 12, 'Número con #'); eq(numeroIssue(''), null, 'Número vacío'); eq(numeroIssue(7), 7, 'Número entero');
for (const malo of ['0', '-3', 'abc', '1.5', 3000000000]) lanza(() => numeroIssue(malo), `Número inválido ${malo}`);
const crudos = [
  { number: 1, title: 'Login', state: 'open', body: 'Detalle', assignees: [{ login: 'Ana-Torres' }], labels: [{ name: 'bug' }], milestone: { title: 'Sprint 1', due_on: '2026-12-10T08:00:00Z' }, html_url: 'https://github.com/o/r/issues/1', updated_at: '2026-11-20T10:00:00Z' },
  { number: 2, title: 'PR', state: 'open', pull_request: {} },
  { number: 3, title: 'Reportes', state: 'closed', assignees: [], html_url: 'https://evil.example/3' },
  { number: 'x', title: 'malo', state: 'open' },
];
const iss = issuesDesde(crudos);
eq(iss.map(i => i.numero), [1, 3], 'Filtra pull requests y filas inválidas');
eq(iss[0].hito, { titulo: 'Sprint 1', vence: '2026-12-10T08:00:00Z' }, 'Hito del issue');
eq(iss[1].url, null, 'Solo enlaces de github.com');
eq(issuesDesde(null), [], 'Respuesta no válida');
eq(prsDesde([{ number: 5, title: 'a', state: 'closed', merged_at: '2026-01-01T00:00:00Z' }, { number: 6, title: 'b', state: 'open', draft: true }]).map(p => p.estado), ['integrado', 'borrador'], 'Estados de PR');
eq(hitosDesde([{ number: 1, title: 'S1', state: 'open', open_issues: 1, closed_issues: 3 }])[0].avance, 75, 'Avance del hito');
eq(commitsDesde([{ sha: 'a'.repeat(40), commit: { message: 'Primera línea\n\ncuerpo', author: { name: 'Ana', date: '2026-11-01T00:00:00Z' } } }, { sha: 'corto' }]).map(c => [c.sha, c.mensaje, c.autor]), [['aaaaaaa', 'Primera línea', 'Ana']], 'Commits');
const sug = sugerenciasGithub(iss, [
  { id_tarea: 10, titulo: 'A', estado: 'en_curso', github_issue: 3 },
  { id_tarea: 11, titulo: 'B', estado: 'entregada', github_issue: 1 },
  { id_tarea: 12, titulo: 'C', estado: 'en_curso', github_issue: 1 },
  { id_tarea: 13, titulo: 'D', estado: 'pendiente', github_issue: null },
]);
eq(sug.map(s => [s.id_tarea, s.estado_sugerido]), [[10, 'entregada'], [11, 'en_curso']], 'Sugerencias solo cuando no coinciden');
eq(responsableSugerido(iss[0], [{ id_usuario: 4, github_login: null }, { id_usuario: 9, github_login: 'ana-torres' }]), 9, 'Responsable por login sin distinguir mayúsculas');
eq(responsableSugerido(iss[1], [{ id_usuario: 9, github_login: 'ana-torres' }]), null, 'Sin responsable sugerido');

// ---------- API ----------
async function api(cookie, ruta, body, method = body === undefined ? 'GET' : 'POST') {
  const r = await fetch(base + ruta, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const t = await r.text(); let data; try { data = JSON.parse(t); } catch { data = t; }
  return { status: r.status, data };
}
const st = (r, e, m) => { assert.equal(r.status, e, `${m}: ${JSON.stringify(r.data).slice(0, 160)}`); checks++; return r; };
async function login(correo, clave = CLAVE) {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo, clave }) });
  assert.equal(r.status, 200, `Login ${correo}`);
  return r.headers.get('set-cookie').split(';')[0];
}
const correo = n => `${n}.${marca}@prueba.local`;
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
const dia = d => { const x = new Date(`${hoy}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };

try {
  await db.connect();
  const roles = Object.fromEntries((await db.query('SELECT nombre, id_rol FROM rol')).rows.map(r => [r.nombre, r.id_rol]));
  const admin = await login('admin@noahtech.pe', CLAVE_DEMO);
  for (const [n, rol] of [['ana', 'colaborador'], ['beto', 'colaborador'], ['jefa', 'jefe_area'], ['otro', 'jefe_area']])
    st(await api(admin, '/api/usuarios', { nombres: `Prueba ${n}`, apellidos: marca, correo: correo(n), clave: CLAVE, id_rol: roles[rol], id_area: 3 }), 201, `Crear ${n}`);
  const ids = Object.fromEntries((await db.query('SELECT split_part(correo, \'.\', 1) n, id_usuario FROM usuario WHERE apellidos=$1', [marca])).rows.map(r => [r.n, r.id_usuario]));
  const [ana, beto, jefa, otro] = await Promise.all(['ana', 'beto', 'jefa', 'otro'].map(n => login(correo(n))));

  // Usuario de GitHub
  st(await api(admin, `/api/usuarios/${ids.ana}`, { github_login: 'ana-' }, 'PATCH'), 400, 'Login de GitHub inválido');
  st(await api(admin, `/api/usuarios/${ids.ana}`, { github_login: `@ana-${marca}` }, 'PATCH'), 200, 'Guardar login de GitHub');
  eq((await db.query('SELECT github_login FROM usuario WHERE id_usuario=$1', [ids.ana])).rows[0].github_login, `ana-${marca}`, 'Login guardado sin @');
  st(await api(admin, `/api/usuarios/${ids.beto}`, { github_login: `ANA-${marca}` }, 'PATCH'), 409, 'Login repetido (sin distinguir mayúsculas)');
  st(await api(ana, `/api/usuarios/${ids.ana}`, { github_login: 'otra' }, 'PATCH'), 403, 'Un colaborador no edita usuarios');

  // Importación: permisos y validación (sin red)
  st(await api(ana, `/api/github/importar?url=${encodeURIComponent(REPO)}`), 403, 'Vista previa: colaborador');
  st(await api(jefa, '/api/github/importar?url=https%3A%2F%2Fgitlab.com%2Fa%2Fb'), 400, 'Vista previa: URL que no es de GitHub');
  const plan = (tareas, extra = {}) => ({ repositorio_github: REPO, nombre: `Importado ${marca}`, descripcion: 'Desde GitHub', fecha_inicio: hoy, fecha_entrega: dia(30), tareas, ...extra });
  const t = (n, id_responsable, extra = {}) => ({ github_issue: n, titulo: `Issue ${n}`, descripcion: 'Cuerpo', id_responsable, rol_asignado: 'Desarrollo', fecha_entrega: dia(10), ...extra });
  st(await api(ana, '/api/github/importar', plan([])), 403, 'Importar: colaborador');
  st(await api(jefa, '/api/github/importar', plan([], { repositorio_github: 'http://github.com/a/b' })), 400, 'Importar: URL sin HTTPS');
  st(await api(jefa, '/api/github/importar', plan([t(1, ids.ana), t(1, ids.beto)])), 400, 'Importar: issue repetido');
  st(await api(jefa, '/api/github/importar', plan([t(1, ids.ana, { fecha_entrega: dia(40) })])), 400, 'Importar: fecha fuera del plazo');
  st(await api(jefa, '/api/github/importar', plan([t(1, ids.ana, { titulo: '' })])), 400, 'Importar: título vacío');
  st(await api(jefa, '/api/github/importar', plan([t('x', ids.ana)])), 400, 'Importar: número inválido');
  st(await api(jefa, '/api/github/importar', plan([t(1, ids.ana), t(2, ids.otro)])), 400, 'Importar: responsable que es otro jefe');
  eq((await db.query('SELECT count(*)::int n FROM proyecto WHERE nombre=$1', [`Importado ${marca}`])).rows[0].n, 0, 'Un rechazo no deja proyecto a medias');
  st(await api(admin, '/api/github/importar', plan([t(1, ids.ana)])), 400, 'Importar como administrador sin jefe');

  const imp = st(await api(jefa, '/api/github/importar', plan([t(1, ids.ana), t(2, ids.ana), t(3, ids.jefa, { rol_asignado: 'Revisión' })])), 201, 'Importar repositorio');
  const idp = imp.data.id_proyecto;
  eq(imp.data.tareas, 3, 'Tres tareas importadas');
  const proy = (await db.query('SELECT repositorio_github, estado, id_jefe FROM proyecto WHERE id_proyecto=$1', [idp])).rows[0];
  eq([proy.repositorio_github, proy.estado, proy.id_jefe], [REPO, 'en_curso', ids.jefa], 'Proyecto importado con repositorio, estado y jefe');
  eq((await db.query('SELECT id_usuario, rol_en_proyecto FROM proyecto_miembro WHERE id_proyecto=$1 ORDER BY id_usuario', [idp])).rows,
    [{ id_usuario: ids.ana, rol_en_proyecto: 'Desarrollo' }, { id_usuario: ids.jefa, rol_en_proyecto: 'Jefe de proyecto' }].sort((a, b) => a.id_usuario - b.id_usuario), 'Equipo formado al importar');
  const tareas = (await db.query('SELECT id_tarea, github_issue, id_responsable FROM tarea WHERE id_proyecto=$1 ORDER BY github_issue', [idp])).rows;
  eq(tareas.map(x => x.github_issue), [1, 2, 3], 'Tareas vinculadas a sus issues');

  // Panel del repositorio: alcance (se rechaza antes de llamar a GitHub)
  st(await api(null, `/api/proyectos/${idp}/github`), 401, 'Panel sin sesión');
  st(await api(otro, `/api/proyectos/${idp}/github`), 404, 'Panel: jefe de otro proyecto');
  st(await api(beto, `/api/proyectos/${idp}/github`), 404, 'Panel: colaborador ajeno');
  st(await api(jefa, `/api/proyectos/${idp}/github?vista=ramas`), 400, 'Panel: vista no válida');
  st(await api(ana, `/api/proyectos/${idp}/github?vista=ramas`), 400, 'Panel: integrante con vista no válida');

  // Vincular una tarea con un issue
  const [t1, t2] = tareas;
  st(await api(jefa, `/api/tareas/${t1.id_tarea}`, { github_issue: 2 }, 'PATCH'), 409, 'Issue ya vinculado a otra tarea');
  st(await api(jefa, `/api/tareas/${t1.id_tarea}`, { github_issue: 'abc' }, 'PATCH'), 400, 'Número de issue inválido');
  st(await api(ana, `/api/tareas/${t1.id_tarea}`, { github_issue: 9 }, 'PATCH'), 403, 'El colaborador no cambia el vínculo');
  st(await api(jefa, `/api/tareas/${t1.id_tarea}`, { github_issue: '#9' }, 'PATCH'), 200, 'Cambiar el issue vinculado');
  st(await api(jefa, `/api/tareas/${t2.id_tarea}`, { github_issue: '' }, 'PATCH'), 200, 'Quitar el vínculo');
  eq((await db.query("SELECT valor_anterior, valor_nuevo FROM historial_tarea WHERE id_tarea=ANY($1::int[]) AND campo='github_issue' ORDER BY id_cambio", [[t1.id_tarea, t2.id_tarea]])).rows,
    [{ valor_anterior: '1', valor_nuevo: '9' }, { valor_anterior: '2', valor_nuevo: null }], 'Historial de cambios de vínculo');
  const hist = await fetch(`${base}/tareas/${t1.id_tarea}/reportes`, { headers: { cookie: jefa } });
  ok(hist.status === 200 && (await hist.text()).includes('Issue de GitHub: #1 → #9'), 'El cambio de issue se ve en «Cambios de la tarea»');

  // Crear una tarea vinculada
  const nueva = { titulo: 'Desde issue', rol_asignado: 'Desarrollo', id_responsable: ids.ana, fecha_entrega: dia(5) };
  st(await api(jefa, `/api/proyectos/${idp}/tareas`, { ...nueva, github_issue: 3 }), 409, 'Crear tarea con issue ya vinculado');
  st(await api(jefa, `/api/proyectos/${idp}/tareas`, { ...nueva, github_issue: 4 }), 201, 'Crear tarea vinculada');
  st(await api(jefa, `/api/proyectos/${idp}/tareas`, { ...nueva, github_issue: '' }), 201, 'Crear tarea sin vínculo');
  const sinRepo = st(await api(jefa, '/api/proyectos', { nombre: `Sin repo ${marca}`, fecha_inicio: hoy, fecha_entrega: dia(20) }), 201, 'Proyecto sin repositorio');
  await db.query("INSERT INTO proyecto_miembro VALUES ($1,$2,'Desarrollo')", [sinRepo.data.id_proyecto, ids.ana]);
  st(await api(jefa, `/api/proyectos/${sinRepo.data.id_proyecto}/tareas`, { ...nueva, github_issue: 1 }), 400, 'Vincular issue sin repositorio');

  // La página del proyecto muestra el número del issue
  const pagina = await (await fetch(`${base}/proyectos/${idp}`, { headers: { cookie: jefa } })).text();
  ok(pagina.includes(`${REPO}/issues/9`), 'La tarea muestra el enlace a su issue');
  const imp2 = await fetch(`${base}/proyectos/importar`, { headers: { cookie: ana }, redirect: 'manual' });
  ok([303, 307, 308].includes(imp2.status), 'Un colaborador no entra a la importación');
  console.log(`GitHub (sin red): ${checks} verificaciones correctas.`);
} finally {
  await db.query('DELETE FROM proyecto WHERE id_jefe IN (SELECT id_usuario FROM usuario WHERE apellidos=$1)', [marca]).catch(() => {});
  await db.query('DELETE FROM usuario WHERE apellidos=$1', [marca]).catch(e => console.error('Limpieza:', e.message));
  await db.end();
}
