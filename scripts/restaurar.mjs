// Restaura un respaldo en una base VACÍA. Nunca sobrescribe una base que ya tiene el sistema.
// Uso: RESTAURAR_EN=postgresql://usuario:clave@host:puerto/base_vacia npm run db:restore -- respaldos/noah-....dump
// Sin RESTAURAR_EN se usa DATABASE_URL (solo si esa base está vacía).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import pg from 'pg';
import { binarioPg, conexionLibpq, uriSegura } from './pg-herramientas.mjs';

const archivo = process.argv[2];
if (!archivo || !fs.existsSync(archivo)) { console.error('✖ Indica el archivo de respaldo: npm run db:restore -- respaldos/noah-AAAAMMDD-HHMMSS.dump'); process.exit(1); }
const destino = process.env.RESTAURAR_EN || process.env.DATABASE_URL;
const pgrestore = binarioPg('pg_restore');
if (!pgrestore) { console.error('✖ No se encontró pg_restore.'); process.exit(1); }

const c = conexionLibpq(destino);
const { configDBDesdeEntorno } = await import('../lib/db-config.mjs');
const anterior = process.env.DATABASE_URL;
process.env.DATABASE_URL = destino;
const cliente = new pg.Client(configDBDesdeEntorno());
process.env.DATABASE_URL = anterior;
await cliente.connect();
const ocupada = (await cliente.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'")).rows[0].n;
await cliente.end();
if (ocupada) {
  console.error(`✖ La base destino ${uriSegura(destino)} no está vacía (${ocupada} tablas). Crea una base nueva (createdb) y vuelve a intentarlo.`);
  process.exit(1);
}
console.log(`Restaurando ${archivo} en ${uriSegura(destino)}…`);
const r = spawnSync(pgrestore, ['--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', '--dbname', c.url, archivo], { env: c.env, encoding: 'utf8' });
c.limpiar();
if (r.status !== 0) { console.error(`✖ pg_restore falló (no se aplicó nada, transacción única):\n${r.stderr.trim()}`); process.exit(1); }
console.log('✔ Restauración completa. Siguiente paso: npm run doctor (con DATABASE_URL apuntando a esta base) y npm run db:migrate si faltan migraciones.');
