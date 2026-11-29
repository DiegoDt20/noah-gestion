import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ESTADOS, cuerpoObjeto, error, fechaOk, idValido, puedeGestionar, requerir, textoValido, type ProyectoFila } from "@/lib/acceso";

// RF-04: edición, cambio de jefe (administrador), cambio de estado y cierre de un proyecto.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requerir(["jefe_area", "administrador"]);
  if ("r" in a) return a.r;
  const id = idValido((await params).id);
  if (!id) return error("Proyecto no encontrado", 404);
  const b = await cuerpoObjeto(req);
  if (!b) return error("Solicitud no válida");

  const nombre = b.nombre === undefined ? undefined : textoValido(b.nombre, 120);
  if (nombre === null || nombre === false) return error("El nombre es obligatorio y admite hasta 120 caracteres");
  const descripcion = b.descripcion === undefined ? undefined : textoValido(b.descripcion, 4000);
  if (descripcion === false) return error("La descripción admite hasta 4000 caracteres");
  if (b.fecha_inicio !== undefined && !fechaOk(b.fecha_inicio)) return error("La fecha de inicio no es válida");
  if (b.fecha_entrega !== undefined && !fechaOk(b.fecha_entrega)) return error("La fecha de entrega no es válida");
  if (b.estado !== undefined && !ESTADOS.includes(b.estado)) return error("El estado debe ser pendiente, en curso o entregada");
  const id_jefe = b.id_jefe === undefined ? undefined : idValido(b.id_jefe);
  if (id_jefe === null) return error("Jefe de área no válido");
  if (id_jefe !== undefined && a.s.rol !== "administrador") return error("Solo el administrador puede cambiar el jefe del proyecto", 403);
  if ([nombre, descripcion, b.fecha_inicio, b.fecha_entrega, b.estado, id_jefe].every(v => v === undefined)) return error("No hay cambios que guardar");

  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const p: ProyectoFila | undefined = (await c.query("SELECT * FROM proyecto WHERE id_proyecto=$1 FOR UPDATE", [id])).rows[0];
    const fallo = async (m: string, s = 400) => { await c.query("ROLLBACK"); return error(m, s); };
    if (!p) return fallo("Proyecto no encontrado", 404);
    if (!puedeGestionar(a.s, p)) return fallo("Solo el jefe del proyecto o el administrador puede modificarlo", 403);

    const inicio = b.fecha_inicio ?? p.fecha_inicio, entrega = b.fecha_entrega ?? p.fecha_entrega;
    if (entrega < inicio) return fallo("La fecha de entrega no puede ser anterior a la de inicio");
    if (b.fecha_inicio !== undefined || b.fecha_entrega !== undefined) {
      const fuera = (await c.query("SELECT count(*)::int n FROM tarea WHERE id_proyecto=$1 AND (fecha_entrega<$2 OR fecha_entrega>$3)", [id, inicio, entrega])).rows[0].n;
      if (fuera) return fallo(`${fuera} tarea(s) quedarían fuera del nuevo plazo. Cambia primero su fecha de entrega.`, 409);
    }
    if (b.estado === "entregada" && p.estado !== "entregada") {
      const abiertas = (await c.query("SELECT count(*)::int n FROM tarea WHERE id_proyecto=$1 AND estado<>'entregada'", [id])).rows[0].n;
      if (abiertas) return fallo(`No se puede cerrar: ${abiertas} tarea(s) siguen pendientes o en curso.`, 409);
    }

    const sets: string[] = [], vals: unknown[] = [];
    const add = (col: string, v: unknown) => { vals.push(v); sets.push(`${col}=$${vals.length}`); };
    if (nombre !== undefined) add("nombre", nombre);
    if (descripcion !== undefined) add("descripcion", descripcion);
    if (b.fecha_inicio !== undefined) add("fecha_inicio", b.fecha_inicio);
    if (b.fecha_entrega !== undefined) add("fecha_entrega", b.fecha_entrega);
    if (b.estado !== undefined) add("estado", b.estado);
    if (id_jefe !== undefined && id_jefe !== p.id_jefe) {
      const jefe = (await c.query("SELECT u.id_area, r.nombre rol FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE u.id_usuario=$1 AND u.activo", [id_jefe])).rows[0];
      if (!jefe || jefe.rol !== "jefe_area") return fallo("El responsable debe ser un jefe de área activo");
      if (!jefe.id_area) return fallo("El jefe de área no tiene un área asignada");
      add("id_jefe", id_jefe); add("id_area", jefe.id_area);
      await c.query(
        `INSERT INTO proyecto_miembro (id_proyecto,id_usuario,rol_en_proyecto) VALUES ($1,$2,'Jefe de proyecto')
         ON CONFLICT (id_proyecto,id_usuario) DO UPDATE SET rol_en_proyecto='Jefe de proyecto'`, [id, id_jefe]);
      // El jefe anterior permanece como integrante solo si conserva tareas asignadas.
      await c.query(
        `DELETE FROM proyecto_miembro m WHERE m.id_proyecto=$1 AND m.id_usuario=$2
           AND NOT EXISTS (SELECT 1 FROM tarea t WHERE t.id_proyecto=$1 AND t.id_responsable=$2)`, [id, p.id_jefe]);
    }
    if (sets.length) { vals.push(id); await c.query(`UPDATE proyecto SET ${sets.join(", ")} WHERE id_proyecto=$${vals.length}`, vals); }
    await c.query("COMMIT");
    return NextResponse.json({ ok: true });
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
