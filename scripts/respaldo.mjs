// Respaldo completo de la base (incluye usuarios, proyectos, reportes y documentos guardados en PostgreSQL).
// Uso: npm run db:backup                      → respaldos/noah-AAAAMMDD-HHMMSS.dump
//      RESPALDOS_DIR=/ruta RESPALDOS_CONSERVAR=30 npm run db:backup
// El archivo contiene datos personales y hashes de contraseñas: guárdalo cifrado y fuera del repositorio.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { binarioPg, conexionLibpq, uriSegura } from './pg-herramientas.mjs';

const dir = path.resolve(process.env.RESPALDOS_DIR || 'respaldos');
const conservar = Math.max(1, Number(process.env.RESPALDOS_CONSERVAR || 14));
const pgdump = binarioPg('pg_dump');
if (!pgdump) { console.error('✖ No se encontró pg_dump. Instala las herramientas cliente de PostgreSQL o define PG_BIN.'); process.exit(1); }

fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const ahora = new Date().toISOString().replace(/[-:]/g, '');
const sello = `${ahora.slice(0, 8)}-${ahora.slice(9, 15)}-${ahora.slice(16, 19)}`; // AAAAMMDD-HHMMSS-mmm (UTC)
const archivo = path.join(dir, `noah-${sello}.dump`);
const parcial = archivo + '.parcial';
const c = conexionLibpq();
console.log(`Respaldando ${uriSegura(c.url)} con ${path.basename(path.dirname(path.dirname(pgdump)))}/pg_dump…`);
const r = spawnSync(pgdump, ['--format=custom', '--compress=6', '--no-owner', '--no-privileges', '--file', parcial, '--dbname', c.url], { env: c.env, encoding: 'utf8' });
c.limpiar();
if (r.status !== 0) { fs.rmSync(parcial, { force: true }); console.error(`✖ pg_dump falló:\n${r.stderr.trim()}`); process.exit(1); }

// Comprobación: el archivo debe poder listarse con pg_restore.
const pgrestore = binarioPg('pg_restore');
const lista = pgrestore ? spawnSync(pgrestore, ['--list', parcial], { encoding: 'utf8' }) : { status: 0, stdout: '' };
if (lista.status !== 0 || (pgrestore && !/TABLE DATA public usuario/.test(lista.stdout))) {
  fs.rmSync(parcial, { force: true });
  console.error('✖ El respaldo generado no es legible o no contiene la tabla de usuarios.');
  process.exit(1);
}
fs.renameSync(parcial, archivo);
fs.chmodSync(archivo, 0o600);
const mb = (fs.statSync(archivo).size / 1048576).toFixed(2);
console.log(`✔ Respaldo creado: ${archivo} (${mb} MB)`);

// Rotación: conserva los N respaldos más recientes con el patrón propio.
const antiguos = fs.readdirSync(dir).filter(f => /^noah-\d{8}-\d{6}(-\d{3})?\.dump$/.test(f)).sort().reverse().slice(conservar);
for (const f of antiguos) { fs.unlinkSync(path.join(dir, f)); console.log(`  - eliminado respaldo antiguo ${f}`); }
