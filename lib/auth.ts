import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { query } from "./db";
import { firmar, verificar, type Rol, type Sesion } from "./token";

export { firmar, verificar };
export type { Rol, Sesion };

/**
 * Verifica la firma del token y lo contrasta con la base: el usuario debe seguir activo y la
 * versión de sesión debe coincidir. Devuelve nombre, rol y área vigentes, de modo que un cambio
 * de rol o una desactivación se aplican de inmediato y no al vencer el token.
 */
export async function sesionDesdeToken(token: string): Promise<Sesion | null> {
  const t = await verificar(token);
  if (!t) return null;
  const filas = await query<{ nombres: string; apellidos: string; correo: string; rol: Rol; id_area: number | null; sesion_version: number }>(
    `SELECT u.nombres, u.apellidos, u.correo, r.nombre AS rol, u.id_area, u.sesion_version
       FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE u.id_usuario=$1 AND u.activo`, [t.id]);
  const u = filas[0];
  if (!u || u.sesion_version !== (t.v ?? 0)) return null;
  return { id: t.id, nombre: `${u.nombres} ${u.apellidos}`, correo: u.correo, rol: u.rol, id_area: u.id_area, v: u.sesion_version };
}

// Una consulta por solicitud aunque la llamen el layout, la página y los componentes.
export const sesionActual = cache(async (): Promise<Sesion | null> => {
  const t = (await cookies()).get("token")?.value;
  return t ? sesionDesdeToken(t) : null;
});

/**
 * Para páginas del servidor: exige una sesión vigente y, opcionalmente, uno de los roles.
 * Sin sesión válida se elimina la cookie; con un rol no permitido se vuelve al inicio.
 */
export async function exigirSesion(roles?: Rol[]): Promise<Sesion> {
  const s = await sesionActual();
  if (!s) redirect("/api/auth/salir");
  if (roles && !roles.includes(s.rol)) redirect("/");
  return s;
}

/** Invalida todos los tokens emitidos para el usuario. */
export async function revocarSesiones(id_usuario: number): Promise<void> {
  await query("UPDATE usuario SET sesion_version = sesion_version + 1 WHERE id_usuario=$1", [id_usuario]);
}

export const ROL_TEXTO: Record<Rol, string> = {
  gerencia: "Gerencia",
  jefe_area: "Jefe de área",
  colaborador: "Colaborador",
  administrador: "Administrador",
};
