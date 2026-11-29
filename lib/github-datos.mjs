// Funciones puras para los datos de GitHub: sin red ni base de datos, para poder probarlas aisladas.

const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** Usuario de GitHub: null si está vacío; lanza un error si no tiene un formato válido. */
export function loginGithub(valor) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') throw new Error('El usuario de GitHub no es válido');
  const t = valor.trim().replace(/^@/, '');
  if (!t) return null;
  if (!LOGIN_RE.test(t)) throw new Error('El usuario de GitHub solo admite letras, números y guiones (hasta 39 caracteres)');
  return t;
}

/** Número de issue: null si está vacío; lanza un error si no es un entero positivo. */
export function numeroIssue(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const t = typeof valor === 'string' ? valor.trim().replace(/^#/, '') : valor;
  const n = typeof t === 'number' ? t : /^\d{1,10}$/.test(t) ? Number(t) : NaN;
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) throw new Error('El número de issue no es válido');
  return n;
}

const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : null);
const fecha = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? v : null);
const logins = lista => (Array.isArray(lista) ? lista.map(u => u?.login).filter(l => typeof l === 'string').slice(0, 10) : []);

/** Issues (sin pull requests) de la respuesta de /repos/{o}/{r}/issues. */
export function issuesDesde(datos) {
  if (!Array.isArray(datos)) return [];
  return datos
    .filter(x => x && typeof x === 'object' && !('pull_request' in x) && Number.isSafeInteger(x.number) && x.number > 0
      && typeof x.title === 'string' && (x.state === 'open' || x.state === 'closed'))
    .map(x => ({
      numero: x.number,
      titulo: x.title.slice(0, 500),
      descripcion: texto(x.body, 4000),
      estado: x.state,
      responsables: logins(x.assignees),
      etiquetas: Array.isArray(x.labels) ? x.labels.map(l => (typeof l === 'string' ? l : l?.name)).filter(n => typeof n === 'string').slice(0, 10) : [],
      hito: x.milestone && typeof x.milestone.title === 'string' ? { titulo: x.milestone.title.slice(0, 200), vence: fecha(x.milestone.due_on) } : null,
      actualizado: fecha(x.updated_at),
      cerrado: fecha(x.closed_at),
      url: typeof x.html_url === 'string' && x.html_url.startsWith('https://github.com/') ? x.html_url : null,
    }));
}

/** Pull requests de /repos/{o}/{r}/pulls. */
export function prsDesde(datos) {
  if (!Array.isArray(datos)) return [];
  return datos
    .filter(x => x && Number.isSafeInteger(x.number) && typeof x.title === 'string')
    .map(x => ({
      numero: x.number,
      titulo: x.title.slice(0, 500),
      estado: x.merged_at ? 'integrado' : x.state === 'open' ? (x.draft ? 'borrador' : 'abierto') : 'cerrado',
      autor: typeof x.user?.login === 'string' ? x.user.login : null,
      rama: texto(x.head?.ref, 200),
      actualizado: fecha(x.updated_at),
      url: typeof x.html_url === 'string' && x.html_url.startsWith('https://github.com/') ? x.html_url : null,
    }));
}

/** Hitos de /repos/{o}/{r}/milestones. */
export function hitosDesde(datos) {
  if (!Array.isArray(datos)) return [];
  return datos
    .filter(x => x && Number.isSafeInteger(x.number) && typeof x.title === 'string')
    .map(x => {
      const abiertos = Number.isSafeInteger(x.open_issues) ? x.open_issues : 0, cerrados = Number.isSafeInteger(x.closed_issues) ? x.closed_issues : 0;
      return {
        numero: x.number,
        titulo: x.title.slice(0, 200),
        estado: x.state === 'closed' ? 'cerrado' : 'abierto',
        vence: fecha(x.due_on),
        abiertos, cerrados,
        avance: abiertos + cerrados ? Math.round(cerrados / (abiertos + cerrados) * 100) : null,
        url: typeof x.html_url === 'string' && x.html_url.startsWith('https://github.com/') ? x.html_url : null,
      };
    });
}

/** Commits recientes de /repos/{o}/{r}/commits. */
export function commitsDesde(datos) {
  if (!Array.isArray(datos)) return [];
  return datos
    .filter(x => x && typeof x.sha === 'string' && /^[0-9a-f]{40}$/.test(x.sha))
    .map(x => ({
      sha: x.sha.slice(0, 7),
      mensaje: (texto(x.commit?.message, 1000) ?? '').split('\n')[0].slice(0, 200),
      autor: typeof x.author?.login === 'string' ? x.author.login : texto(x.commit?.author?.name, 100),
      fecha: fecha(x.commit?.author?.date),
      url: typeof x.html_url === 'string' && x.html_url.startsWith('https://github.com/') ? x.html_url : null,
    }));
}

/**
 * Sugerencias para el jefe cuando GitHub y Noah no coinciden. Nunca cambian nada por sí solas.
 * tareas: [{ id_tarea, titulo, estado, github_issue }]
 */
export function sugerenciasGithub(issues, tareas) {
  const porNumero = new Map(issues.map(i => [i.numero, i]));
  const out = [];
  for (const t of tareas) {
    const i = t.github_issue ? porNumero.get(t.github_issue) : undefined;
    if (!i) continue;
    if (i.estado === 'closed' && t.estado !== 'entregada')
      out.push({ id_tarea: t.id_tarea, issue: i.numero, estado_sugerido: 'entregada', motivo: `El issue #${i.numero} se cerró en GitHub, pero la tarea «${t.titulo}» sigue ${t.estado === 'en_curso' ? 'en curso' : 'pendiente'}.` });
    else if (i.estado === 'open' && t.estado === 'entregada')
      out.push({ id_tarea: t.id_tarea, issue: i.numero, estado_sugerido: 'en_curso', motivo: `La tarea «${t.titulo}» está entregada, pero el issue #${i.numero} sigue abierto en GitHub.` });
  }
  return out;
}

/** Responsable sugerido: el primer asignado del issue que tenga cuenta activa en Noah. usuarios: [{ id_usuario, github_login }] */
export function responsableSugerido(issue, usuarios) {
  for (const login of issue.responsables) {
    const u = usuarios.find(x => x.github_login && x.github_login.toLowerCase() === login.toLowerCase());
    if (u) return u.id_usuario;
  }
  return null;
}
