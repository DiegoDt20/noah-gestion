// Aplica en orden todas las migraciones de db/migrations sin borrar datos.
// Todas son repetibles: ejecutarlas sobre una base ya actualizada no cambia nada.
// Uso: npm run db:migrate   (usa DATABASE_URL de .env.local; revisa el destino antes de ejecutar)
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import fs from 'node:fs';
import pg from 'pg';

if (!process.env.DATABASE_URL) { console.error('Falta DATABASE_URL en .env.local'); process.exit(1); }
const dir = new URL('../db/migrations/', import.meta.url);
const archivos = fs.readdirSync(dir).filter(f => /^\d{3}_.+\.sql$/.test(f)).sort();
const destino = new URL(process.env.DATABASE_URL);
console.log(`Destino: ${destino.hostname}:${destino.port || 5432}${destino.pathname}`);

const c = new pg.Client(configDBDesdeEntorno());
await c.connect();
try {
  if (!(await c.query("SELECT to_regclass('public.usuario') t")).rows[0].t) {
    console.error('La base no tiene el esquema del sistema. Para una base nueva usa "npm run db:setup".');
    process.exit(1);
  }
  for (const f of archivos) {
    await c.query(fs.readFileSync(new URL(f, dir), 'utf8'));
    console.log(`  ✔ ${f}`);
  }
  console.log(`Migraciones al día (${archivos.length}). No se borraron datos.`);
} catch (e) {
  console.error(`✖ Falló una migración: ${e.message}`);
  process.exitCode = 1;
} finally {
  await c.end();
}
