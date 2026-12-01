// Diagnóstico de configuración y conexión. No muestra secretos ni modifica datos.
// Uso: npm run doctor
import fs from 'node:fs';
import net from 'node:net';
import pg from 'pg';

const resultados = [];
const bien = (t) => resultados.push(['✔', t]);
const aviso = (t, como) => resultados.push(['!', t, como]);
const mal = (t, como) => resultados.push(['✖', t, como]);
const puertoOcupado = (port, host = '127.0.0.1') => new Promise(r => {
  const s = net.connect({ port, host }); s.setTimeout(800);
  s.once('connect', () => { s.destroy(); r(true); }); s.once('error', () => r(false)); s.once('timeout', () => { s.destroy(); r(false); });
});

// 1. Node y dependencias
const mayor = Number(process.versions.node.split('.')[0]);
mayor >= 24 ? bien(`Node ${process.versions.node}`) : mal(`Node ${process.versions.node}: se requiere 24 o superior`, 'Instala Node.js 24 LTS.');
fs.existsSync('node_modules/next') ? bien('Dependencias instaladas') : mal('Faltan dependencias', 'Ejecuta "npm ci".');

// 2. Variables de entorno
if (!fs.existsSync('.env.local')) mal('No existe .env.local', 'Copia .env.example a .env.local y complétalo.');
const env = process.env;
let url = null;
try { url = new URL(env.DATABASE_URL); bien(`DATABASE_URL apunta a ${url.hostname}:${url.port || 5432}${url.pathname}`); }
catch { mal('DATABASE_URL falta o no es una URI válida', 'Revisa .env.local (formato postgresql://usuario:clave@host:puerto/base).'); }
const jwt = env.JWT_SECRET || '';
jwt.length >= 32 ? bien('JWT_SECRET definido (≥ 32 caracteres)') : mal('JWT_SECRET falta o es corto', 'Genera uno con: node -e "console.log(require(\'node:crypto\').randomBytes(48).toString(\'base64url\'))"');
env.ANTHROPIC_API_KEY ? bien('ANTHROPIC_API_KEY presente (no se valida aquí; usa npm run check:ia)') : aviso('IA sin clave: el asistente mostrará «pendiente de activación»', 'Es lo esperado hasta activar Claude.');

// 3. Base de datos
if (url) {
  const local = ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  const puerto = Number(url.port || 5432);
  if (local && !(await puertoOcupado(puerto))) {
    mal(`Nada escucha en ${url.hostname}:${puerto}`, fs.existsSync('.local/postgres') ? 'Inicia la base con "npm run local" (arranca el clúster del proyecto).' : 'Inicia PostgreSQL o corrige el puerto en DATABASE_URL.');
  } else {
    const { configDBDesdeEntorno } = await import('../lib/db-config.mjs');
    const c = new pg.Client({ ...configDBDesdeEntorno(), connectionTimeoutMillis: 5000 });
    try {
      await c.connect();
      const v = (await c.query('SHOW server_version')).rows[0].server_version;
      bien(`Conexión a PostgreSQL ${v}`);
      if (local && fs.existsSync('.local/postgres')) {
        const dirServidor = (await c.query('SHOW data_directory').catch(() => ({ rows: [{}] }))).rows[0].data_directory;
        if (dirServidor && !fs.realpathSync('.local/postgres').startsWith(fs.realpathSync(dirServidor)) && !fs.realpathSync(dirServidor).startsWith(fs.realpathSync('.local/postgres')))
          aviso(`El puerto ${puerto} lo atiende otro servidor (${dirServidor}), no el clúster de .local/postgres`, 'Comprueba que es la base que quieres usar.');
      }
      const objetos = {
        'esquema base (usuario)': "SELECT to_regclass('public.usuario') IS NOT NULL ok",
        '007 reportes (fecha_reporte)': "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='reporte_avance' AND column_name='fecha_reporte') ok",
        '008 recordatorios': "SELECT to_regclass('public.recordatorio_lectura') IS NOT NULL ok",
        '011 alertas (vigente)': "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='alerta' AND column_name='vigente') ok",
        '012 documentos': "SELECT to_regclass('public.fragmento_documento') IS NOT NULL ok",
        '013 repositorio GitHub': "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='proyecto' AND column_name='repositorio_github') ok",
        '014 límite de acceso': "SELECT to_regclass('public.login_intento') IS NOT NULL ok",
        '015 sesiones e historial de tareas': "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='usuario' AND column_name='sesion_version') AND to_regclass('public.historial_tarea') IS NOT NULL ok",
        '018 notificaciones push': "SELECT to_regclass('public.suscripcion_push') IS NOT NULL AND to_regclass('public.notificacion_envio') IS NOT NULL ok",
        '017 alerta de riesgo de atraso': "SELECT pg_get_constraintdef(oid) LIKE '%riesgo_atraso%' ok FROM pg_constraint WHERE conname='alerta_tipo_check'",
        '016 vínculos con GitHub': "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='tarea' AND column_name='github_issue') AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='usuario' AND column_name='github_login') ok",
      };
      const faltan = [];
      for (const [n, q] of Object.entries(objetos)) if (!(await c.query(q)).rows[0].ok) faltan.push(n);
      if (!faltan.length) bien('Esquema actualizado (todas las migraciones aplicadas)');
      else if (faltan[0].startsWith('esquema base')) mal('La base está vacía', 'Para una base nueva de demostración: "npm run db:setup" (borra lo existente).');
      else mal(`Migraciones pendientes: ${faltan.join(', ')}`, 'Respalda la base y ejecuta "npm run db:migrate".');
      if (!faltan.length) {
        const r = (await c.query("SELECT count(*) FILTER (WHERE activo)::int activos, count(*) FILTER (WHERE activo AND id_rol=4)::int admins FROM usuario")).rows[0];
        r.admins ? bien(`${r.activos} usuarios activos, ${r.admins} administrador(es)`) : mal('No hay administradores activos', 'Reactiva uno desde la base o crea uno nuevo.');
        const demo = (await c.query("SELECT count(*)::int n FROM usuario WHERE correo LIKE '%@noahtech.pe' AND activo")).rows[0].n;
        if (demo && env.NODE_ENV === 'production') aviso('Hay cuentas demo activas en producción', 'Desactívalas o cambia sus contraseñas.');
      }
    } catch (e) {
      const como = e.code === '28P01' || /password/.test(e.message) ? 'Usuario o contraseña de la base incorrectos, o el puerto lo ocupa otro servidor PostgreSQL.'
        : e.code === '3D000' ? 'La base no existe: créala con createdb o corrige el nombre en DATABASE_URL.'
        : /certificate|SSL|TLS/i.test(e.message) ? 'Revisa DATABASE_SSL y DATABASE_CA_CERT.'
        : 'Revisa host, puerto y credenciales.';
      mal(`No se pudo conectar: ${e.code || ''} ${e.message.split('\n')[0]}`, como);
    } finally { await c.end().catch(() => {}); }
  }
}

// 4. Puerto de la aplicación
const puertoApp = Number(env.PORT || 3002);
if (await puertoOcupado(puertoApp)) {
  const r = await fetch(`http://127.0.0.1:${puertoApp}/login`).then(r => r.text()).catch(() => '');
  /NOAH TECH/.test(r) ? bien(`La aplicación ya responde en http://localhost:${puertoApp}`) : aviso(`El puerto ${puertoApp} está ocupado por otro programa`, '"npm run local" elegirá automáticamente otro puerto libre.');
} else aviso(`La aplicación no está iniciada en el puerto ${puertoApp}`, 'Iníciala con "npm run local".');

for (const [s, t, como] of resultados) console.log(`${s} ${t}${como ? `\n    → ${como}` : ''}`);
const errores = resultados.filter(r => r[0] === '✖').length;
console.log(errores ? `\n${errores} problema(s) por resolver.` : '\nTodo listo.');
process.exitCode = errores ? 1 : 0;
