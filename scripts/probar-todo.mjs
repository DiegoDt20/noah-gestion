// Ejecuta todas las verificaciones locales en orden y muestra un resumen.
// Requiere servidor y base de DEMOSTRACIÓN activos (las pruebas crean y borran datos temporales).
// Uso: TEST_BASE_URL=http://127.0.0.1:3002 npm run test:todo
// No realiza llamadas a Anthropic ni a GitHub.
import { spawnSync } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const PASOS = [
  ['TypeScript', npm, ['run', '-s', 'typecheck']],
  ['Diagnóstico', npm, ['run', '-s', 'doctor']],
  ['Secreto JWT', npm, ['run', '-s', 'test:secreto']],
  ['Usuarios, roles, proyectos y tareas', npm, ['run', '-s', 'test:usuarios']],
  ['Límite de acceso', npm, ['run', '-s', 'test:login']],
  ['RF-07 Reportes', npm, ['run', '-s', 'test:rf07']],
  ['RF-08 Recordatorios', npm, ['run', '-s', 'test:rf08']],
  ['RF-09 Consulta de reportes', npm, ['run', '-s', 'test:rf09']],
  ['RF-10 Panel', npm, ['run', '-s', 'test:rf10']],
  ['RF-11 Alertas', npm, ['run', '-s', 'test:rf11']],
  ['Semáforo predictivo', npm, ['run', '-s', 'test:semaforo']],
  ['Parte semanal', npm, ['run', '-s', 'test:parte']],
  ['Notificaciones y app instalable', npm, ['run', '-s', 'test:notificaciones']],
  ['RF-12 Documentos', npm, ['run', '-s', 'test:rf12']],
  ['RF-15 Indicadores', process.execPath, ['--env-file=.env.local', 'scripts/test-rf15.mjs']],
  ['RF-16 Exportación', npm, ['run', '-s', 'test:exportacion']],
  ['Repositorio GitHub (sin red)', process.execPath, ['--env-file=.env.local', 'scripts/test-repositorio-github.mjs']],
  ['Editar repositorio', process.execPath, ['--env-file=.env.local', 'scripts/test-editar-repositorio.mjs']],
  ['GitHub: importar y vincular (sin red)', npm, ['run', '-s', 'test:github']],
  ['IA: cliente simulado', npm, ['run', '-s', 'test:claude']],
  ['IA: permisos', process.execPath, ['--env-file=.env.local', 'scripts/test-ia-permisos.mjs']],
  ['IA: búsqueda del asistente', process.execPath, ['--env-file=.env.local', 'scripts/test-busqueda-asistente.mjs']],
  ['IA: flujo simulado', npm, ['run', '-s', 'test:ia:simulada']],
  ['Respaldo y restauración', npm, ['run', '-s', 'test:respaldo']],
];

const filas = [];
const inicio = Date.now();
for (const [nombre, cmd, args] of PASOS) {
  const t = Date.now();
  process.stdout.write(`• ${nombre}… `);
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: process.env, timeout: 600000 });
  const salida = `${r.stdout || ''}${r.stderr || ''}`.trim().split('\n').filter(Boolean);
  const ok = r.status === 0;
  const resumen = ok ? (salida.at(-1) ?? 'sin errores') : (salida.find(l => /AssertionError|Error:|✖/.test(l)) || salida.at(-1) || 'sin salida');
  console.log(`${ok ? '✔' : '✖'} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  filas.push({ nombre, ok, resumen: resumen?.slice(0, 160) });
}
console.log('\nResumen');
for (const f of filas) console.log(`${f.ok ? '✔' : '✖'} ${f.nombre}: ${f.resumen}`);
const fallos = filas.filter(f => !f.ok).length;
console.log(`\n${filas.length - fallos}/${filas.length} grupos correctos en ${((Date.now() - inicio) / 1000).toFixed(0)} s.`);
process.exitCode = fallos ? 1 : 0;
