import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { numeroIssue } from "@/lib/github-datos.mjs";
import { cargarProyecto, cuerpoObjeto, error, fechaOk, idValido, puedeGestionar, requerir, textoValido } from "@/lib/acceso";

// RF-05: asignación de tareas con su responsable, rol y fecha de entrega
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requerir(["jefe_area", "administrador"]);
  if ("r" in a) return a.r;
  const idp = idValido((await params).id);
  const p = idp ? await cargarProyecto(idp) : null;
  if (!p) return error("Proyecto no encontrado", 404);
  if (!puedeGestionar(a.s, p)) return error("Solo el jefe del proyecto puede asignar tareas", 403);

  if (p.estado === "entregada") return error("El proyecto está cerrado. Reábrelo para asignar tareas.", 409);
  const b = await cuerpoObjeto(req);
  if (!b) return error("Solicitud no válida");
  const titulo = textoValido(b.titulo, 150), descripcion = textoValido(b.descripcion, 4000), rol_asignado = textoValido(b.rol_asignado, 60);
  const id_responsable = idValido(b.id_responsable), fecha_entrega = b.fecha_entrega;
  if (titulo === false) return error("El título admite hasta 150 caracteres");
  if (descripcion === false) return error("La descripción admite hasta 4000 caracteres");
  if (rol_asignado === false) return error("El rol asignado admite hasta 60 caracteres");
  if (!titulo) return error("Escribe el título de la tarea");
  if (!id_responsable) return error("Elige al responsable");
  if (!rol_asignado) return error("Escribe el rol asignado");
  if (!fechaOk(fecha_entrega)) return error("La fecha de entrega no es válida");
  if (fecha_entrega < p.fecha_inicio || fecha_entrega > p.fecha_entrega)
    return error(`La fecha de entrega debe estar entre el inicio y la entrega del proyecto`);
  const miembro = await query(
    "SELECT 1 FROM proyecto_miembro m JOIN usuario u ON u.id_usuario=m.id_usuario WHERE m.id_proyecto=$1 AND m.id_usuario=$2 AND u.activo",
    [p.id_proyecto, id_responsable]);
  if (!miembro.length) return error("El responsable debe ser un integrante activo del proyecto");
  let github_issue: number | null;
  try { github_issue = numeroIssue(b.github_issue); } catch { return error("El número de issue no es válido"); }
  if (github_issue) {
    if (!p.repositorio_github) return error("El proyecto no tiene un repositorio de GitHub registrado");
    const otra = await query<{ titulo: string }>("SELECT titulo FROM tarea WHERE id_proyecto=$1 AND github_issue=$2", [p.id_proyecto, github_issue]);
    if (otra.length) return error(`El issue #${github_issue} ya está vinculado a la tarea «${otra[0].titulo}»`, 409);
  }

  const r = await query(
    `INSERT INTO tarea (id_proyecto,id_responsable,titulo,descripcion,rol_asignado,fecha_entrega,github_issue)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id_tarea`,
    [p.id_proyecto, id_responsable, titulo, descripcion, rol_asignado, fecha_entrega, github_issue]
  ).catch(e => { if (e?.code === "23505") return null; throw e; });
  if (!r) return error("Ese issue ya está vinculado a otra tarea del proyecto", 409);
  return NextResponse.json({ ok: true, id_tarea: r[0].id_tarea }, { status: 201 });
}
