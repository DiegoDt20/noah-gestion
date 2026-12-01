// Utilidades compartidas para invocar pg_dump / pg_restore con la misma conexión y TLS de la aplicación.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Ruta del binario de PostgreSQL: PATH, PG_BIN o carpetas habituales (versión más alta primero). */
export function binarioPg(programa) {
  if (process.env.PG_BIN) { const p = path.join(process.env.PG_BIN, programa); if (fs.existsSync(p)) return p; }
  const enPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', [programa], { encoding: 'utf8' });
  const rutas = [];
  for (const raiz of ['/usr/lib/postgresql', '/opt/homebrew/opt', 'C:/Program Files/PostgreSQL']) {
    if (!fs.existsSync(raiz)) continue;
    for (const v of fs.readdirSync(raiz).sort((a, b) => parseInt(b.replace(/\D+/g, '')) - parseInt(a.replace(/\D+/g, '')))) {
      const p = path.join(raiz, v, 'bin', programa + (process.platform === 'win32' ? '.exe' : ''));
      if (fs.existsSync(p)) rutas.push(p);
    }
  }
  // Se prefiere la versión instalada más alta: pg_dump debe ser igual o más nuevo que el servidor.
  if (rutas.length) return rutas[0];
  if (enPath.status === 0) return enPath.stdout.trim().split('\n')[0];
  return null;
}

/** URI y variables de entorno libpq equivalentes a la configuración de la aplicación. */
export function conexionLibpq(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('Falta DATABASE_URL');
  const env = { ...process.env };
  let temporal = null;
  if (process.env.DATABASE_SSL === 'true') {
    env.PGSSLMODE = 'verify-full';
    if (process.env.DATABASE_CA_CERT) {
      temporal = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'noah-ca-')), 'ca.pem');
      fs.writeFileSync(temporal, process.env.DATABASE_CA_CERT.replace(/\\n/g, '\n'), { mode: 0o600 });
      env.PGSSLROOTCERT = temporal;
    } else if (process.env.DATABASE_CA_CERT_FILE && fs.existsSync(process.env.DATABASE_CA_CERT_FILE)) env.PGSSLROOTCERT = process.env.DATABASE_CA_CERT_FILE;
    else env.PGSSLROOTCERT = 'system';
  } else env.PGSSLMODE = 'disable';
  return { url, env, limpiar: () => { if (temporal) fs.rmSync(path.dirname(temporal), { recursive: true, force: true }); } };
}

/** Oculta la contraseña de una URI para mostrarla. */
export const uriSegura = (u) => { try { const x = new URL(u); if (x.password) x.password = '***'; return `${x.hostname}:${x.port || 5432}${x.pathname}`; } catch { return '(URI no válida)'; } };
