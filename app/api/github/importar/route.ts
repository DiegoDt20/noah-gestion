import { NextResponse } from "next/server";
import { pool, query } from "@/lib/db";
import { cuerpoObjeto, error, fechaOk, idValido, requerir, textoValido } from "@/lib/acceso";
import { ErrorGithub, consultarRepo, repoDesdeUrl } from "@/lib/github";
import { hitosDesde, issuesDesde, numeroIssue, responsableSugerido } from "@/lib/github-datos.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const MAX_TAREAS = 300;

/** Personas que pueden recibir tareas importadas: colaboradores y jefes de área activos. */
const candidatos = () => query<{ id_usuario: number; nombre: string; rol: string; github_login: string | null }>(
  `SELECT u.id_usuario, u.nombres||' '||u.apellidos nombre, r.nombre rol, u.github_login FROM usuario u JOIN rol r ON r.id_rol=u.id_rol
    WHERE u.activo AND r.nombre IN ('colaborador','jefe_area') ORDER BY nombre`);

// Vista previa: datos del repositorio, issues abiertos con responsable sugerido e hitos. No guarda nada.
export async function GET(req: Request) {
  const a = await requerir(["jefe_area", "administrador"]);
  if ("r" in a) return a.r;
  try {
    const repo = repoDesdeUrl(new URL(req.url).searchParams.get("url"));
    if (!repo) return error("Indica la URL del repositorio");
    const [info, iss, hit] = await Promise.all([
      consultarRepo(repo, "", 0),
      consultarRepo(repo, "/issues?state=open&sort=created&direction=asc", 3),
      consultarRepo(repo, "/milestones?state=open&sort=due_on&direction=asc"),
    ]);
    const d = (info.datos ?? {}) as Record<string, unknown>;
    const usuarios = await candidatos();
    const existente = await query<{ id_proyecto: number; nombre: string }>(
      "SELECT id_proyecto, nombre FROM proyecto WHERE lower(rtrim(repositorio_github,'/')) IN (lower($1), lower($1)||'.git') LIMIT 1", [repo.url]);
    return NextResponse.json({
      repositorio: { url: repo.url, nombre: typeof d.name === "string" ? d.name : repo.nombre, descripcion: typeof d.description === "string" ? d.description.slice(0, 4000) : null, privado: d.private === true },
      issues: issuesDesde(iss.datos).map(i => ({ ...i, responsable_sugerido: responsableSugerido(i, usuarios) })),
      hay_mas: iss.hay_mas,
      hitos: hitosDesde(hit.datos),
      usuarios: usuarios.map(({ id_usuario, nombre, rol, github_login }) => ({ id_usuario, nombre, rol, github_login })),
      proyecto_existente: existente[0] ?? null,
    }, { headers });
  } catch (e) {
    if (e instanceof ErrorGithub) return error(e.message, e.status);
    throw e;
  }
}

// Crea el proyecto con los issues elegidos como tareas. Los datos llegan revisados por el jefe en la vista previa.
export async function POST(req: Request) {
  const a = await requerir(["jefe_area", "administrador"]);
  if ("r" in a) return a.r;
  const b = await cuerpoObjeto(req);
  if (!b) return error("Solicitud no válida");

  let repo;
  try { repo = repoDesdeUrl(b.repositorio_github); } catch (e) { return error(e instanceof Error ? e.message : "URL de GitHub inválida"); }
  if (!repo) return error("Indica la URL del repositorio");
  const nombre = textoValido(b.nombre, 120), descripcion = textoValido(b.descripcion, 4000);
  if (!nombre) return error("Escribe el nombre del proyecto (hasta 120 caracteres)");
  if (descripcion === false) return error("La descripción admite hasta 4000 caracteres");
  const { fecha_inicio, fecha_entrega } = b;
  if (!fechaOk(fecha_inicio) || !fechaOk(fecha_entrega)) return error("Las fechas no son válidas");
  if (fecha_entrega < fecha_inicio) return error("La fecha de entrega no puede ser anterior a la de inicio");
  if (!Array.isArray(b.tareas)) return error("Indica las tareas a importar");
  if (b.tareas.length > MAX_TAREAS) return error(`Se pueden importar hasta ${MAX_TAREAS} issues a la vez`);

  type Nueva = { github_issue: number; titulo: string; descripcion: string | null; id_responsable: number; rol_asignado: string; fecha_entrega: string };
  const tareas: Nueva[] = [];
  const vistos = new Set<number>();
  for (const [n, t] of (b.tareas as unknown[]).entries()) {
    const fila = `Tarea ${n + 1}`;
    if (!t || typeof t !== "object") return error(`${fila}: datos no válidos`);
    const x = t as Record<string, unknown>;
    let issue: number | null;
    try { issue = numeroIssue(x.github_issue); } catch { return error(`${fila}: el número de issue no es válido`); }
    if (!issue) return error(`${fila}: falta el número de issue`);
    if (vistos.has(issue)) return error(`El issue #${issue} aparece dos veces`);
    vistos.add(issue);
    const titulo = textoValido(x.titulo, 150), desc = textoValido(x.descripcion, 4000), rol = textoValido(x.rol_asignado, 60);
    const resp = idValido(x.id_responsable);
    if (!titulo) return error(`Issue #${issue}: el título es obligatorio y admite hasta 150 caracteres`);
    if (desc === false) return error(`Issue #${issue}: la descripción admite hasta 4000 caracteres`);
    if (!rol) return error(`Issue #${issue}: escribe el rol asignado (hasta 60 caracteres)`);
    if (!resp) return error(`Issue #${issue}: elige al responsable`);
    if (!fechaOk(x.fecha_entrega)) return error(`Issue #${issue}: la fecha de entrega no es válida`);
    if (x.fecha_entrega < fecha_inicio || x.fecha_entrega > fecha_entrega) return error(`Issue #${issue}: la fecha de entrega debe estar dentro del plazo del proyecto`);
    tareas.push({ github_issue: issue, titulo, descripcion: desc, id_responsable: resp, rol_asignado: rol, fecha_entrega: x.fecha_entrega });
  }

  let id_jefe = a.s.id;
  if (a.s.rol === "administrador") {
    id_jefe = idValido(b.id_jefe) ?? 0;
    if (!id_jefe) return error("Elige el jefe de área responsable");
  }

  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const fallo = async (m: string, s = 400) => { await c.query("ROLLBACK"); return error(m, s); };
    const jefe = (await c.query(
      "SELECT u.id_area, r.nombre rol FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE u.id_usuario=$1 AND u.activo", [id_jefe])).rows[0];
    if (!jefe || jefe.rol !== "jefe_area") return fallo("El responsable del proyecto debe ser un jefe de área activo");
    if (!jefe.id_area) return fallo("El jefe de área no tiene un área asignada");

    // Los responsables deben ser colaboradores activos o el propio jefe del proyecto.
    const ids = [...new Set(tareas.map(t => t.id_responsable))];
    const validos = new Set((await c.query<{ id_usuario: number }>(
      `SELECT u.id_usuario FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE u.id_usuario=ANY($1::int[]) AND u.activo AND (r.nombre='colaborador' OR u.id_usuario=$2)`,
      [ids, id_jefe])).rows.map(r => r.id_usuario));
    const invalido = tareas.find(t => !validos.has(t.id_responsable));
    if (invalido) return fallo(`Issue #${invalido.github_issue}: el responsable debe ser un colaborador activo o el jefe del proyecto`);

    const idp = (await c.query<{ id_proyecto: number }>(
      `INSERT INTO proyecto (id_area,id_jefe,nombre,descripcion,fecha_inicio,fecha_entrega,repositorio_github,estado)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id_proyecto`,
      [jefe.id_area, id_jefe, nombre, descripcion, fecha_inicio, fecha_entrega, repo.url, tareas.length ? "en_curso" : "pendiente"])).rows[0].id_proyecto;
    await c.query("INSERT INTO proyecto_miembro (id_proyecto,id_usuario,rol_en_proyecto) VALUES ($1,$2,'Jefe de proyecto')", [idp, id_jefe]);
    for (const id of ids) {
      if (id === id_jefe) continue;
      const rol = tareas.find(t => t.id_responsable === id)!.rol_asignado;
      await c.query("INSERT INTO proyecto_miembro (id_proyecto,id_usuario,rol_en_proyecto) VALUES ($1,$2,$3)", [idp, id, rol]);
    }
    for (const t of tareas)
      await c.query(
        `INSERT INTO tarea (id_proyecto,id_responsable,titulo,descripcion,rol_asignado,fecha_entrega,github_issue) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [idp, t.id_responsable, t.titulo, t.descripcion, t.rol_asignado, t.fecha_entrega, t.github_issue]);
    await c.query("COMMIT");
    return NextResponse.json({ ok: true, id_proyecto: idp, tareas: tareas.length }, { status: 201 });
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
