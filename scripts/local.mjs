// Arranque local en un solo paso: inicia el clúster PostgreSQL del proyecto si hace falta,
// detecta conflictos de puertos y lanza la aplicación en un puerto libre.
// Uso: npm run local            (puerto preferido 3002, o PORT=3005 npm run local)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const CLUSTER = process.env.PG_CLUSTER_DIR || '.local/postgres';
const libre = (port) => new Promise(r => { const s = net.createServer().once('error', () => r(false)).once('listening', () => s.close(() => r(true))).listen(port, '0.0.0.0'); });
const escucha = (port) => new Promise(r => { const s = net.connect({ port, host: '127.0.0.1' }); s.setTimeout(800); s.once('connect', () => { s.destroy(); r(true); }); s.once('error', () => r(false)); s.once('timeout', () => { s.destroy(); r(false); }); });
const salir = (m) => { console.error(`✖ ${m}`); process.exit(1); };

function binPostgres(programa) {
  const enPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', [programa], { encoding: 'utf8' });
  if (enPath.status === 0) return enPath.stdout.trim().split('\n')[0];
  const version = fs.existsSync(`${CLUSTER}/PG_VERSION`) ? fs.readFileSync(`${CLUSTER}/PG_VERSION`, 'utf8').trim() : null;
  const candidatos = [`/usr/lib/postgresql/${version}/bin/${programa}`, ...['18', '17', '16', '15', '14'].map(v => `/usr/lib/postgresql/${v}/bin/${programa}`), `/opt/homebrew/opt/postgresql@${version}/bin/${programa}`];
  return candidatos.find(c => fs.existsSync(c)) ?? null;
}

async function prepararBase() {
  let url;
  try { url = new URL(process.env.DATABASE_URL); } catch { salir('DATABASE_URL falta o no es válida en .env.local. Ejecuta "npm run doctor".'); }
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
  const puerto = Number(url.port || 5432);
  if (!local) { console.log(`• Base remota: ${url.hostname} (no se inicia nada localmente)`); return; }
  if (await escucha(puerto)) {
    // Algo escucha: comprobar que es nuestra base y que las credenciales sirven.
    const { configDBDesdeEntorno } = await import('../lib/db-config.mjs');
    const pg = (await import('pg')).default;
    const c = new pg.Client({ ...configDBDesdeEntorno(), connectionTimeoutMillis: 4000 });
    try { await c.connect(); console.log(`✔ PostgreSQL responde en ${url.hostname}:${puerto}${url.pathname}`); }
    catch (e) {
      salir(`El puerto ${puerto} está ocupado, pero la conexión falla (${e.code || e.message}).\n  Puede ser otro servidor PostgreSQL usando ese puerto.\n  Solución: elige un puerto libre, inícialo con el clúster del proyecto y actualiza DATABASE_URL.\n  Ejemplo: PG_PORT=55440 npm run local -- --base-en-puerto`);
    } finally { await c.end().catch(() => {}); }
    return;
  }
  if (!fs.existsSync(CLUSTER)) salir(`No hay PostgreSQL en ${url.hostname}:${puerto} ni clúster en ${CLUSTER}.\n  Inicia tu PostgreSQL o corrige DATABASE_URL. Más ayuda: npm run doctor`);
  const pgctl = binPostgres('pg_ctl');
  if (!pgctl) salir('No se encontró pg_ctl. Instala PostgreSQL o añade su carpeta bin al PATH.');
  console.log(`• Iniciando el clúster del proyecto en 127.0.0.1:${puerto}…`);
  const r = spawnSync(pgctl, ['-D', CLUSTER, '-l', path.join(path.dirname(CLUSTER), 'postgres.log'), '-w', '-t', '30', '-o', `-h 127.0.0.1 -p ${puerto} -k ${process.platform === 'win32' ? '""' : '/tmp'}`, 'start'], { encoding: 'utf8' });
  if (r.status !== 0) salir(`No se pudo iniciar PostgreSQL:\n${(r.stdout + r.stderr).trim()}\n  Revisa el registro postgres.log junto al clúster`);
  console.log('✔ PostgreSQL iniciado');
}

async function elegirPuertoApp() {
  const preferido = Number(process.env.PORT || 3002);
  // Dos "next dev" en la misma carpeta comparten .next y se corrompen mutuamente:
  // si la aplicación ya corre en algún puerto habitual, se reutiliza en lugar de lanzar otra.
  const habituales = [...new Set([preferido, ...Array.from({ length: 21 }, (_, i) => 3000 + i)])];
  for (const p of habituales) {
    if (!(await escucha(p))) continue;
    const html = await fetch(`http://127.0.0.1:${p}/login`, { signal: AbortSignal.timeout(3000) }).then(r => r.text()).catch(() => '');
    if (/NOAH TECH/.test(html)) { console.log(`✔ La aplicación ya está en marcha: http://localhost:${p}\n  (Para reiniciarla, detén ese proceso con Ctrl+C y vuelve a ejecutar npm run local.)`); process.exit(0); }
  }
  for (let p = preferido; p < preferido + 20; p++) if (await libre(p)) {
    if (p !== preferido) console.log(`! El puerto ${preferido} está ocupado por otro programa; se usará ${p}.`);
    return p;
  }
  salir(`No hay puertos libres entre ${preferido} y ${preferido + 19}.`);
}

// Opción: iniciar el clúster en otro puerto (PG_PORT) y actualizar DATABASE_URL en .env.local.
if (process.argv.includes('--base-en-puerto')) {
  const nuevo = Number(process.env.PG_PORT);
  if (!nuevo || !(await libre(nuevo))) salir('Indica en PG_PORT un puerto libre, por ejemplo PG_PORT=55440.');
  const archivo = path.resolve('.env.local');
  const texto = fs.readFileSync(archivo, 'utf8');
  fs.copyFileSync(archivo, `${archivo}.respaldo`);
  fs.writeFileSync(archivo, texto.replace(/^(DATABASE_URL=postgres(?:ql)?:\/\/[^@\n]*@(?:127\.0\.0\.1|localhost)):\d+/m, `$1:${nuevo}`));
  const u = new URL(process.env.DATABASE_URL); u.port = String(nuevo); process.env.DATABASE_URL = u.toString();
  console.log(`✔ DATABASE_URL actualizado al puerto ${nuevo} (copia anterior en .env.local.respaldo)`);
}

await prepararBase();
const puerto = await elegirPuertoApp();
console.log(`• Iniciando la aplicación en http://localhost:${puerto}  (Ctrl+C para detener)\n`);
const hijo = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(puerto)], { stdio: 'inherit', env: { ...process.env, PORT: String(puerto) } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill(s));
hijo.on('exit', code => process.exit(code ?? 0));
