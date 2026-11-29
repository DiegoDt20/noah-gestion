// Inicializa una base REAL (sin datos de demostración): esquema, roles, áreas y un único administrador.
// Se niega a ejecutarse si la base ya tiene tablas, para no borrar datos.
// Uso: ADMIN_CORREO=persona@empresa.pe ADMIN_NOMBRES="Nombre" ADMIN_APELLIDOS="Apellido" npm run db:init
//      La contraseña se genera aleatoriamente y se muestra una sola vez (o define ADMIN_CLAVE, mínimo 12 caracteres).
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const correo = (process.env.ADMIN_CORREO || '').trim().toLowerCase();
const nombres = (process.env.ADMIN_NOMBRES || '').trim(), apellidos = (process.env.ADMIN_APELLIDOS || '').trim();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || !nombres || !apellidos) {
  console.error('✖ Define ADMIN_CORREO, ADMIN_NOMBRES y ADMIN_APELLIDOS.'); process.exit(1);
}
if (/@noahtech\.pe$/.test(correo) && /^(admin|gerencia|jefe|carlos|maria)@/.test(correo)) { console.error('✖ No uses un correo de las cuentas de demostración.'); process.exit(1); }
const generada = !process.env.ADMIN_CLAVE;
const clave = process.env.ADMIN_CLAVE || crypto.randomBytes(18).toString('base64url');
if (clave.length < 12) { console.error('✖ ADMIN_CLAVE debe tener al menos 12 caracteres.'); process.exit(1); }

const c = new pg.Client(configDBDesdeEntorno());
await c.connect();
try {
  const tablas = (await c.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'")).rows[0].n;
  if (tablas) { console.error(`✖ La base ya tiene ${tablas} tablas. db:init solo se usa en una base vacía; para actualizar usa npm run db:migrate.`); process.exit(1); }
  await c.query('BEGIN');
  await c.query(fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8').replace(/^DROP TABLE[\s\S]*?;\s*$/m, ''));
  await c.query(`INSERT INTO area (id_area,nombre) VALUES (1,'Gerencia General'),(2,'Gerencia Comercial'),(3,'Tecnologías de Información')`);
  await c.query('INSERT INTO usuario (id_rol,id_area,nombres,apellidos,correo,clave_hash) VALUES (4,1,$1,$2,$3,$4)', [nombres, apellidos, correo, await bcrypt.hash(clave, 12)]);
  await c.query('COMMIT');
  console.log(`✔ Base inicializada sin datos de demostración. Administrador: ${correo}`);
  if (generada) console.log(`  Contraseña temporal (se muestra una sola vez; cámbiala al entrar): ${clave}`);
} catch (e) {
  await c.query('ROLLBACK').catch(() => {});
  console.error(`✖ No se pudo inicializar: ${e.message}`); process.exitCode = 1;
} finally { await c.end(); }
