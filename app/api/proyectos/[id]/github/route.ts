import { NextResponse } from "next/server";
import { cargarProyecto, error, idValido, puedeGestionar, puedeVer, requerir } from "@/lib/acceso";
import { query } from "@/lib/db";
import { ErrorGithub, consultarRepo, repoDesdeUrl } from "@/lib/github";
import { commitsDesde, hitosDesde, issuesDesde, prsDesde, responsableSugerido, sugerenciasGithub } from "@/lib/github-datos.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const VISTAS = ["issues", "prs", "hitos", "commits"] as const;

// Panel del repositorio del proyecto: issues (con su tarea vinculada y sugerencias), pull requests, hitos y commits.
// Solo lectura en GitHub. Respeta el alcance de acceso al proyecto en Noah.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requerir();
  if ("r" in a) return a.r;
  const id = idValido((await params).id);
  const p = id ? await cargarProyecto(id) : null;
  if (!p || !(await puedeVer(a.s, p))) return error("Proyecto no disponible", 404);
  const vista = new URL(req.url).searchParams.get("vista") ?? "issues";
  if (!(VISTAS as readonly string[]).includes(vista)) return error("Vista no válida");
  try {
    const repo = repoDesdeUrl(p.repositorio_github);
    if (!repo) return error("Este proyecto no tiene un repositorio de GitHub registrado", 404);

    if (vista === "prs") {
      const { datos, hay_mas } = await consultarRepo(repo, "/pulls?state=all&sort=updated&direction=desc");
      return NextResponse.json({ prs: prsDesde(datos), hay_mas }, { headers });
    }
    if (vista === "hitos") {
      const { datos, hay_mas } = await consultarRepo(repo, "/milestones?state=all&sort=due_on&direction=asc");
      return NextResponse.json({ hitos: hitosDesde(datos), hay_mas }, { headers });
    }
    if (vista === "commits") {
      const { datos } = await consultarRepo(repo, "/commits");
      return NextResponse.json({ commits: commitsDesde(datos).slice(0, 50), hay_mas: false }, { headers });
    }

    // Issues abiertos; en repositorios con muchos pull requests estos ocupan parte de cada página.
    const { datos, hay_mas } = await consultarRepo(repo, "/issues?state=open&sort=updated&direction=desc", 3);
    const issues = issuesDesde(datos);
    const tareas = await query<{ id_tarea: number; titulo: string; estado: string; github_issue: number | null; responsable: string }>(
      `SELECT t.id_tarea, t.titulo, t.estado, t.github_issue, u.nombres||' '||u.apellidos responsable
         FROM tarea t JOIN usuario u ON u.id_usuario=t.id_responsable WHERE t.id_proyecto=$1 AND t.github_issue IS NOT NULL`, [p.id_proyecto]);
    // Los issues vinculados que no salieron en la lista (cerrados o antiguos) se consultan uno a uno, hasta 50.
    const vistos = new Set(issues.map(i => i.numero));
    const faltan = tareas.map(t => t.github_issue!).filter(n => !vistos.has(n)).slice(0, 50);
    for (let k = 0; k < faltan.length; k += 10) {
      const lote = await Promise.all(faltan.slice(k, k + 10).map(n => consultarRepo(repo, `/issues/${n}`, 0).then(r => r.datos)
        .catch(e => { if (e instanceof ErrorGithub && e.status === 404) return null; throw e; })));
      issues.push(...issuesDesde(lote.filter(Boolean)));
    }
    const gestiona = puedeGestionar(a.s, p) && p.estado !== "entregada";
    // Para crear tareas desde un issue: integrantes activos con su usuario de GitHub, para sugerir responsable.
    const miembros = gestiona ? await query<{ id_usuario: number; github_login: string | null }>(
      `SELECT u.id_usuario, u.github_login FROM proyecto_miembro m JOIN usuario u ON u.id_usuario=m.id_usuario WHERE m.id_proyecto=$1 AND u.activo`, [p.id_proyecto]) : [];
    const porIssue = new Map(tareas.map(t => [t.github_issue, t]));
    return NextResponse.json({
      issues: issues.map(i => {
        const t = porIssue.get(i.numero);
        return { ...i, tarea: t ? { id_tarea: t.id_tarea, titulo: t.titulo, estado: t.estado, responsable: t.responsable } : null,
          responsable_sugerido: gestiona && !t ? responsableSugerido(i, miembros) : null };
      }),
      // Las sugerencias solo se muestran a quien puede confirmarlas.
      sugerencias: gestiona ? sugerenciasGithub(issues, tareas) : [],
      hay_mas,
    }, { headers });
  } catch (e) {
    if (e instanceof ErrorGithub) return error(e.message, e.status);
    throw e;
  }
}
