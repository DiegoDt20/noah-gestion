// Se ejecuta al arrancar el contenedor de la aplicación: espera a la base, la inicializa la primera vez
// (base real, sin datos demo: init-real.mjs con ADMIN_CORREO/ADMIN_NOMBRES/ADMIN_APELLIDOS) y aplica las migraciones.
import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

const esperar = ms => new Promise(r => setTimeout(r, ms));
let vacia;
for (let intento = 1; ; intento++) {
  const c = new pg.Client(configDBDesdeEntorno());
  try {
    await c.connect();
    vacia = !(await c.query("SELECT to_regclass('public.usuario') t")).rows[0].t;
    await c.end();
    break;
  } catch (e) {
    await c.end().catch(() => {});
    if (intento >= 30) { console.error(`✖ No se pudo conectar con la base: ${e.message}`); process.exit(1); }
    console.log(`• Esperando a la base de datos (${intento}/30)…`);
    await esperar(2000);
  }
}
const correr = script => {
  const r = spawnSync(process.execPath, [script], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
if (vacia) {
  if (!process.env.ADMIN_CORREO) {
    console.error('✖ La base está vacía. Define ADMIN_CORREO, ADMIN_NOMBRES y ADMIN_APELLIDOS en docker/produccion.env para crear el primer administrador.');
    process.exit(1);
  }
  console.log('• Base vacía: se crea el esquema y el primer administrador (la contraseña temporal aparece abajo una sola vez).');
  correr('scripts/init-real.mjs');
}
correr('scripts/migrar.mjs');
