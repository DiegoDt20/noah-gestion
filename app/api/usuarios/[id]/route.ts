import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { pool } from "@/lib/db";
import { loginGithub } from "@/lib/github-datos.mjs";
import { CORREO_RE, cuerpoObjeto, error, idValido, requerir, textoValido } from "@/lib/acceso";

const ROL_ADMIN = 4;

// RF-03: editar datos, rol, área, estado activo o contraseña
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requerir(["administrador"]);
  if ("r" in a) return a.r;
  const id = idValido((await params).id);
  if (!id) return error("Usuario no encontrado", 404);
  const b = await cuerpoObjeto(req);
  if (!b) return error("Solicitud no válida");

  const sets: string[] = [];
  const vals: unknown[] = [];
  const add = (col: string, v: unknown) => { vals.push(v); sets.push(`${col}=$${vals.length}`); };

  for (const campo of ["nombres", "apellidos"] as const) {
    if (b[campo] === undefined) continue;
    const t = textoValido(b[campo], 80);
    if (!t) return error("Nombres y apellidos son obligatorios y admiten hasta 80 caracteres");
    add(campo, t);
  }
  if (b.correo !== undefined) {
    const c = textoValido(b.correo, 120);
    if (!c || !CORREO_RE.test(c)) return error("El correo no es válido");
    add("correo", c.toLowerCase());
  }
  if (b.github_login !== undefined) {
    try { add("github_login", loginGithub(b.github_login)); } catch (e) { return error(e instanceof Error ? e.message : "El usuario de GitHub no es válido"); }
  }
  let id_rol: number | null = null;
  if (b.id_rol !== undefined) {
    id_rol = idValido(b.id_rol);
    if (!id_rol) return error("Rol no válido");
    add("id_rol", id_rol);
  }
  let id_area: number | null = null;
  if (b.id_area !== undefined) {
    id_area = b.id_area ? idValido(b.id_area) : null;
    if (b.id_area && !id_area) return error("Área no válida");
    add("id_area", id_area);
  }
  if (b.activo !== undefined) {
    if (typeof b.activo !== "boolean") return error("El estado activo debe ser verdadero o falso");
    add("activo", b.activo);
  }
  const cambiaClave = b.clave !== undefined && b.clave !== "";
  if (cambiaClave) {
    if (typeof b.clave !== "string" || b.clave.length < 8 || b.clave.length > 128) return error("La contraseña debe tener entre 8 y 128 caracteres");
    add("clave_hash", await bcrypt.hash(b.clave, 10));
  }
  if (!sets.length) return error("No hay cambios que guardar");
  if (id === a.s.id && (b.activo === false || (id_rol && id_rol !== ROL_ADMIN)))
    return error("No puedes desactivarte ni quitarte el rol de administrador a ti mismo");

  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    // Serializa los cambios de acceso para no dejar el sistema sin administradores activos.
    await c.query("SELECT pg_advisory_xact_lock(hashtext('usuario_admin'))");
    const actual = (await c.query("SELECT id_rol, activo FROM usuario WHERE id_usuario=$1 FOR UPDATE", [id])).rows[0];
    if (!actual) { await c.query("ROLLBACK"); return error("Usuario no encontrado", 404); }
    if (id_rol && !(await c.query("SELECT 1 FROM rol WHERE id_rol=$1", [id_rol])).rows.length) { await c.query("ROLLBACK"); return error("Rol no válido"); }
    if (id_area && !(await c.query("SELECT 1 FROM area WHERE id_area=$1", [id_area])).rows.length) { await c.query("ROLLBACK"); return error("Área no válida"); }
    const pierdeAdmin = actual.id_rol === ROL_ADMIN && actual.activo && (b.activo === false || (id_rol !== null && id_rol !== ROL_ADMIN));
    if (pierdeAdmin) {
      const otros = (await c.query("SELECT count(*)::int n FROM usuario WHERE id_rol=$1 AND activo AND id_usuario<>$2", [ROL_ADMIN, id])).rows[0].n;
      if (!otros) { await c.query("ROLLBACK"); return error("Debe quedar al menos un administrador activo", 409); }
    }
    // Un cambio de acceso invalida las sesiones abiertas del usuario.
    const cambiaRol = id_rol !== null && id_rol !== actual.id_rol;
    if (cambiaRol || b.activo === false || cambiaClave) sets.push("sesion_version=sesion_version+1");
    vals.push(id);
    await c.query(`UPDATE usuario SET ${sets.join(", ")} WHERE id_usuario=$${vals.length}`, vals);
    await c.query("COMMIT");
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    await c.query("ROLLBACK").catch(() => {});
    if (e?.code === "23505") return error(e?.constraint === "idx_usuario_github_login" ? "Ese usuario de GitHub ya está asignado a otra persona" : "Ya existe un usuario con ese correo", 409);
    throw e;
  } finally {
    c.release();
  }
}
