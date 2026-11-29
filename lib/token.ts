import { SignJWT, jwtVerify } from "jose";
import { secretoSesion } from "./session-secret.mjs";

// Solo firma y verificación criptográfica: se usa también en el middleware (runtime edge, sin base de datos).
export type Rol = "gerencia" | "jefe_area" | "colaborador" | "administrador";
export interface Sesion {
  id: number;
  nombre: string;
  correo: string;
  rol: Rol;
  id_area: number | null;
  /** Versión de sesión del usuario al emitir el token (revocación). */
  v?: number;
}

const secreto = () => new TextEncoder().encode(secretoSesion(process.env.JWT_SECRET, process.env.NODE_ENV));

export async function firmar(s: Sesion): Promise<string> {
  return new SignJWT({ ...s })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(secreto());
}

export async function verificar(token: string): Promise<Sesion | null> {
  try {
    const { payload } = await jwtVerify(token, secreto(), { algorithms: ["HS256"] });
    const p = payload as unknown as Sesion;
    if (!Number.isInteger(p.id) || typeof p.rol !== "string") return null;
    return p;
  } catch {
    return null;
  }
}
