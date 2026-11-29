// Prueba de respaldo y restauración: respalda la base actual, la restaura en una base temporal
// y compara tablas, filas y contenido de documentos. No modifica la base original.
// Requiere permiso CREATEDB en el servidor (la base local de desarrollo lo tiene).
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noah-respaldo-'));
const temporal = `noah_restauracion_${Date.now().toString(36)}`;
const original = new pg.Client(configDBDesdeEntorno());
const urlTemporal = (() => { const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + temporal; return u.toString(); })();
let checks = 0, creada = false;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const correr = (script, env = {}, args = []) => spawnSync(process.execPath, [script, ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });

async function huella(c) {
  const tablas = (await c.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1")).rows.map(r => r.table_name);
  const filas = {};
  for (const t of tablas) filas[t] = (await c.query(`SELECT count(*)::int n FROM "${t}"`)).rows[0].n;
  const docs = (await c.query("SELECT COALESCE(string_agg(COALESCE(md5(contenido_original),'-') || ':' || id_documento, ',' ORDER BY id_documento),'') h FROM documento")).rows[0].h;
  const usuarios = (await c.query("SELECT string_agg(correo||':'||clave_hash||':'||activo, ',' ORDER BY id_usuario) h FROM usuario")).rows[0].h;
  return { tablas, filas, docs, usuarios };
}

try {
  await original.connect();
  const antes = await huella(original);

  const r1 = correr('scripts/respaldo.mjs', { RESPALDOS_DIR: dir });
  assert.equal(r1.status, 0, r1.stderr); checks++;
  const archivo = fs.readdirSync(dir).find(f => f.endsWith('.dump'));
  ok(archivo && fs.statSync(path.join(dir, archivo)).size > 0, 'Se generó el archivo de respaldo');
  ok((fs.statSync(path.join(dir, archivo)).mode & 0o077) === 0, 'El respaldo solo es legible por su dueño');
  ok(!fs.readdirSync(dir).some(f => f.endsWith('.parcial')), 'No quedan archivos parciales');

  await original.query(`CREATE DATABASE "${temporal}"`); creada = true;
  const r2 = correr('scripts/restaurar.mjs', { RESTAURAR_EN: urlTemporal }, [path.join(dir, archivo)]);
  assert.equal(r2.status, 0, r2.stderr + r2.stdout); checks++;

  const destino = new pg.Client({ ...configDBDesdeEntorno(), connectionString: urlTemporal });
  await destino.connect();
  const despues = await huella(destino);
  await destino.end();
  assert.deepEqual(despues.tablas, antes.tablas, 'Mismas tablas'); checks++;
  assert.deepEqual(despues.filas, antes.filas, 'Mismo número de filas en cada tabla'); checks++;
  assert.equal(despues.docs, antes.docs, 'Documentos idénticos byte a byte (md5)'); checks++;
  assert.equal(despues.usuarios, antes.usuarios, 'Usuarios, contraseñas y estado idénticos'); checks++;

  const r3 = correr('scripts/restaurar.mjs', { RESTAURAR_EN: urlTemporal }, [path.join(dir, archivo)]);
  ok(r3.status !== 0 && /no está vacía/.test(r3.stderr), 'Se niega a restaurar sobre una base con datos');
  const r4 = correr('scripts/restaurar.mjs', {}, [path.join(dir, 'no-existe.dump')]);
  ok(r4.status !== 0, 'Archivo inexistente rechazado');

  // Rotación: conserva solo los N más recientes.
  for (const f of ['noah-20200101-000000.dump', 'noah-20200102-000000.dump']) fs.writeFileSync(path.join(dir, f), 'x');
  const r5 = correr('scripts/respaldo.mjs', { RESPALDOS_DIR: dir, RESPALDOS_CONSERVAR: '2' });
  assert.equal(r5.status, 0, r5.stderr); checks++;
  const quedan = fs.readdirSync(dir).filter(f => f.endsWith('.dump')).sort();
  ok(quedan.length === 2 && !quedan.some(f => f.startsWith('noah-2020')), 'La rotación elimina los respaldos más antiguos');

  console.log(`Respaldo y restauración: ${checks} verificaciones correctas (${Object.keys(antes.filas).length} tablas, ${Object.values(antes.filas).reduce((a, b) => a + b, 0)} filas).`);
} finally {
  if (creada) await original.query(`DROP DATABASE IF EXISTS "${temporal}" WITH (FORCE)`).catch(e => console.error('No se pudo eliminar la base temporal:', e.message));
  await original.end();
  fs.rmSync(dir, { recursive: true, force: true });
}
