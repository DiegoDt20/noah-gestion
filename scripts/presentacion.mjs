// Inicia la aplicación con la base de PRESENTACIÓN (sin cuentas de demostración) en lugar de la base de .env.local.
// La base de demostración no se toca y sigue sirviendo para las pruebas automáticas.
// Uso: npm run presentacion          (base noah_presentacion en el mismo servidor que DATABASE_URL)
//      PRESENTACION_DB=otra_base npm run presentacion
import { spawn } from 'node:child_process';

const nombre = process.env.PRESENTACION_DB || 'noah_presentacion';
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(nombre)) { console.error('✖ PRESENTACION_DB no es un nombre de base válido.'); process.exit(1); }
let url;
try { url = new URL(process.env.DATABASE_URL); } catch { console.error('✖ DATABASE_URL falta o no es válida en .env.local.'); process.exit(1); }
url.pathname = `/${nombre}`;

// Si ya hay una copia de la aplicación abierta, "npm run local" la reutilizaría con su base (la de demostración).
for (let p = 3000; p <= 3020; p++) {
  const html = await fetch(`http://127.0.0.1:${p}/login`, { signal: AbortSignal.timeout(1500) }).then(r => r.text()).catch(() => '');
  if (/NOAH TECH/.test(html)) {
    console.error(`✖ La aplicación ya está abierta en el puerto ${p}. Deténla con Ctrl+C y vuelve a ejecutar "npm run presentacion".`);
    process.exit(1);
  }
}
console.log(`• Base de presentación: ${url.hostname}:${url.port || 5432}/${nombre}`);
// Las variables del entorno tienen prioridad sobre .env.local, tanto para Node como para Next.js.
const hijo = spawn(process.execPath, ['--env-file=.env.local', 'scripts/local.mjs'], { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url.toString() } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill(s));
hijo.on('exit', code => process.exit(code ?? 0));
