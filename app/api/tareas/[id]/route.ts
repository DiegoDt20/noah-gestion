import { NextResponse } from "next/server";
import { pool, query } from "@/lib/db";
import { numeroIssue } from "@/lib/github-datos.mjs";
import { cuerpoObjeto, error, fechaOk, idValido, puedeGestionar, puedeVer, requerir, textoValido, type ProyectoFila } from "@/lib/acceso";

const CAMPOS = ["titulo", "descripcion", "rol_asignado", "fecha_entrega", "id_responsable", "github_issue"] as const;

async function cargar(id: number) {
  const r = await query<ProyectoFila & { id_tarea: number }>(
    "SELECT p.*, t.id_tarea FROM tarea t JOIN proyecto p ON p.id_proyecto=t.id_proyecto WHERE t.id_tarea=$1", [id]);
  return r[0] ?? null;
}

// Historial de cambios de la tarea (responsable, fecha y datos).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requerir();
  if ("r" in a) return a.r;
  const id = idValido((await params).id);
  const p = id ? await cargar(id) : null;
  if (!p || !(await puedeVer(a.s, p))) return error("Tarea no encontrada", 404);
  const filas = await query(
    `SELECT h.id_cambio, h.campo, h.valor_anterior, h.valor_nuevo, to_char(h.fecha_hora,'YYYY-MM-DD"T"HH24:MI:SS') fecha_hora,
            u.nombres||' '||u.apellidos usuario
       FROM historial_tarea h JOIN usuario u ON u.id_usuario=h.id_usuario WHERE h.id_tarea=$1 ORDER BY h.fecha_hora, h.id_cambio`, [id]);
  return NextResponse.json(filas);
}

// RF-05: reasignar responsable, cambiar fecha de entrega, editar los datos de la tarea o vincularla con un issue de GitHub.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requerir(["jefe_area", "administrador"]);
  if ("r" in a) return a.r;
  const id = idValido((await params).id);
  if (!id) return error("Tarea no encontrada", 404);
  const b = await cuerpoObjeto(req);
  if (!b) return error("Solicitud no válida");
  if (!CAMPOS.some(k => b[k] !== undefined)) return error("No hay cambios que guardar");

  const nuevos: Partial<Record<(typeof CAMPOS)[number], string | number | null>> = {};
  if (b.titulo !== undefined) { const t = textoValido(b.titulo, 150); if (!t) return error("El título es obligatorio y admite hasta 150 caracteres"); nuevos.titulo = t; }
  if (b.descripcion !== undefined) { const t = textoValido(b.descripcion, 4000); if (t === false) return error("La descripción admite hasta 4000 caracteres"); nuevos.descripcion = t; }
  if (b.rol_asignado !== undefined) { const t = textoValido(b.rol_asignado, 60); if (!t) return error("El rol asignado es obligatorio y admite hasta 60 caracteres"); nuevos.rol_asignado = t; }
  if (b.fecha_entrega !== undefined) { if (!fechaOk(b.fecha_entrega)) return error("La fecha de entrega no es válida"); nuevos.fecha_entrega = b.fecha_entrega; }
  if (b.id_responsable !== undefined) { const r = idValido(b.id_responsable); if (!r) return error("Responsable no válido"); nuevos.id_responsable = r; }
  if (b.github_issue !== undefined) { try { nuevos.github_issue = numeroIssue(b.github_issue); } catch { return error("El número de issue no es válido"); } }

  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const fallo = async (m: string, s = 400) => { await c.query("ROLLBACK"); return error(m, s); };
    const t = (await c.query(
      `SELECT t.*, p.id_jefe, p.fecha_inicio p_inicio, p.fecha_entrega p_entrega, p.estado p_estado, p.repositorio_github
         FROM tarea t JOIN proyecto p ON p.id_proyecto=t.id_proyecto WHERE t.id_tarea=$1 FOR UPDATE OF t`, [id])).rows[0];
    if (!t) return fallo("Tarea no encontrada", 404);
    if (!puedeGestionar(a.s, { id_jefe: t.id_jefe } as ProyectoFila)) return fallo("Solo el jefe del proyecto o el administrador puede modificar la tarea", 403);
    if (t.p_estado === "entregada") return fallo("El proyecto está cerrado. Reábrelo para modificar sus tareas.", 409);
    if (nuevos.fecha_entrega !== undefined && (String(nuevos.fecha_entrega) < t.p_inicio || String(nuevos.fecha_entrega) > t.p_entrega))
      return fallo("La fecha de entrega debe estar entre el inicio y la entrega del proyecto");
    if (nuevos.id_responsable !== undefined && nuevos.id_responsable !== t.id_responsable) {
      const m = (await c.query(
        `SELECT 1 FROM proyecto_miembro m JOIN usuario u ON u.id_usuario=m.id_usuario
          WHERE m.id_proyecto=$1 AND m.id_usuario=$2 AND u.activo`, [t.id_proyecto, nuevos.id_responsable])).rows;
      if (!m.length) return fallo("El nuevo responsable debe ser un integrante activo del proyecto");
    }
    if (nuevos.github_issue && nuevos.github_issue !== t.github_issue) {
      if (!t.repositorio_github) return fallo("El proyecto no tiene un repositorio de GitHub registrado");
      const otra = (await c.query("SELECT titulo FROM tarea WHERE id_proyecto=$1 AND github_issue=$2 AND id_tarea<>$3", [t.id_proyecto, nuevos.github_issue, id])).rows[0];
      if (otra) return fallo(`El issue #${nuevos.github_issue} ya está vinculado a la tarea «${otra.titulo}»`, 409);
    }

    const sets: string[] = [], vals: unknown[] = [];
    for (const k of CAMPOS) {
      if (nuevos[k] === undefined) continue;
      const antes = t[k] === null ? null : String(t[k]), despues = nuevos[k] === null ? null : String(nuevos[k]);
      if (antes === despues) continue;
      vals.push(nuevos[k]); sets.push(`${k}=$${vals.length}`);
      await c.query(
        `INSERT INTO historial_tarea (id_tarea,id_usuario,campo,valor_anterior,valor_nuevo) VALUES ($1,$2,$3,$4,$5)`,
        [id, a.s.id, k === "id_responsable" ? "responsable" : k, antes, despues]);
    }
    if (!sets.length) return fallo("No hay cambios que guardar");
    vals.push(id);
    await c.query(`UPDATE tarea SET ${sets.join(", ")}, actualizado_en=(CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima') WHERE id_tarea=$${vals.length}`, vals);
    await c.query("COMMIT");
    return NextResponse.json({ ok: true, cambios: sets.length });
  } catch (e: any) {
    await c.query("ROLLBACK").catch(() => {});
    if (e?.code === "23505") return error("Ese issue ya está vinculado a otra tarea del proyecto", 409);
    throw e;
  } finally {
    c.release();
  }
}
