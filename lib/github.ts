import { repositorioGithub } from "@/lib/github-repositorio";

/** Error de GitHub con el código HTTP que debe devolver la API de Noah y un mensaje para la persona. */
export class ErrorGithub extends Error {
  constructor(public status: number, mensaje: string) { super(mensaje); }
}

export interface Repo { owner: string; nombre: string; url: string }

/** Propietario y nombre a partir de la URL guardada; null si no hay repositorio. Lanza ErrorGithub si la URL no es válida. */
export function repoDesdeUrl(valor: unknown): Repo | null {
  let url: string | null;
  try { url = repositorioGithub(valor); } catch (e) { throw new ErrorGithub(400, e instanceof Error ? e.message : "La URL del repositorio no es válida"); }
  if (!url) return null;
  const [owner, crudo] = new URL(url).pathname.split("/").filter(Boolean);
  const nombre = crudo.replace(/\.git$/i, "");
  if (!nombre || nombre === "." || nombre === "..") throw new ErrorGithub(400, "La URL del repositorio no es válida");
  return { owner, nombre, url: `https://github.com/${owner}/${nombre}` };
}

/** El token se usa solo para repositorios autorizados explícitamente por el administrador (GITHUB_REPOSITORIES). */
function token(r: Repo): string | undefined {
  const permitidos = (process.env.GITHUB_REPOSITORIES || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  return permitidos.includes(`${r.owner}/${r.nombre}`.toLowerCase()) ? process.env.GITHUB_READ_TOKEN : undefined;
}

/**
 * GET a la API de GitHub para un repositorio. `ruta` es relativa al repositorio ("" = datos del repositorio).
 * Con `paginas` = 0 devuelve un solo objeto (p. ej. un issue); si no, sigue como máximo `paginas` páginas de 100 resultados.
 */
export async function consultarRepo(r: Repo, ruta: string, paginas = 1): Promise<{ datos: unknown; hay_mas: boolean }> {
  const base = `https://api.github.com/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.nombre)}${ruta}`;
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "noah-gestion" };
  const t = token(r);
  if (t) headers.Authorization = `Bearer ${t}`;
  const todos: unknown[] = [];
  let hay_mas = false;
  for (let pagina = 1; pagina <= Math.max(paginas, 1); pagina++) {
    const url = ruta && paginas > 0 ? `${base}${ruta.includes("?") ? "&" : "?"}per_page=100&page=${pagina}` : base;
    let res: Response;
    try { res = await fetch(url, { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) }); }
    catch { throw new ErrorGithub(503, "No se pudo conectar con GitHub. Inténtalo de nuevo."); }
    if (res.status === 404 || res.status === 410) throw new ErrorGithub(404, "Repositorio no encontrado o sin acceso. Verifica la URL y la configuración del acceso privado.");
    if (res.status === 409 && ruta.startsWith("/commits")) return { datos: [], hay_mas: false }; // repositorio vacío
    if (res.status === 401 || res.status === 403 || res.status === 429) throw new ErrorGithub(503, "GitHub rechazó la consulta o se alcanzó el límite de solicitudes. Revisa el acceso e inténtalo más tarde.");
    if (!res.ok) throw new ErrorGithub(502, "GitHub no pudo responder. Inténtalo de nuevo.");
    const datos: unknown = await res.json().catch(() => null);
    if (!ruta || paginas === 0) return { datos, hay_mas: false };
    if (!Array.isArray(datos)) throw new ErrorGithub(502, "La respuesta de GitHub no es válida.");
    todos.push(...datos);
    hay_mas = res.headers.get("link")?.includes('rel="next"') ?? false;
    if (!hay_mas) break;
  }
  return { datos: todos, hay_mas };
}

/**
 * Búsqueda de código dentro del repositorio (API de búsqueda de GitHub). Exige autenticación:
 * solo funciona en repositorios autorizados con GITHUB_READ_TOKEN (GITHUB_REPOSITORIES).
 */
export async function buscarCodigo(r: Repo, texto: string): Promise<{ ruta: string; url: string | null }[]> {
  const t = token(r);
  if (!t) throw new ErrorGithub(403, "La búsqueda de código necesita que el repositorio esté autorizado con un token de GitHub.");
  const q = encodeURIComponent(`${texto} repo:${r.owner}/${r.nombre}`);
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/search/code?q=${q}&per_page=20`, {
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "noah-gestion", Authorization: `Bearer ${t}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
  } catch { throw new ErrorGithub(503, "No se pudo conectar con GitHub. Inténtalo de nuevo."); }
  if (res.status === 403 || res.status === 429) throw new ErrorGithub(503, "GitHub limitó la búsqueda de código; inténtalo en un minuto.");
  if (!res.ok) throw new ErrorGithub(502, "GitHub no pudo buscar en el código.");
  const d = await res.json().catch(() => null) as { items?: { path?: unknown; html_url?: unknown }[] } | null;
  return (d?.items ?? []).filter(i => typeof i.path === "string").map(i => ({ ruta: i.path as string, url: typeof i.html_url === "string" ? i.html_url : null }));
}
