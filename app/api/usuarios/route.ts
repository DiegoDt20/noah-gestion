import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { query } from "@/lib/db";
import { CORREO_RE, cuerpoObjeto, error, idValido, requerir, textoValido } from "@/lib/acceso";

// RF-03: gestión de usuarios y roles (solo administrador)
export async function GET() {
  const a = await requerir(["administrador"]);
  if ("r" in a) return a.r;
  const filas = await query(
    `SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, u.activo, u.id_rol, r.nombre AS rol, u.id_area, ar.nombre AS area
       FROM usuario u JOIN rol r ON r.id_rol=u.id_rol LEFT JOIN area ar ON ar.id_area=u.id_area
      ORDER BY u.id_usuario`
  );
  return NextResponse.json(filas);
}

export async function POST(req: Request) {
  const a = await requerir(["administrador"]);
  if ("r" in a) return a.r;
  const b = await cuerpoObjeto(req);
  if (!b) return error("Solicitud no válida");
  const nombres = textoValido(b.nombres, 80), apellidos = textoValido(b.apellidos, 80), correo = textoValido(b.correo, 120);
  if (nombres === false || apellidos === false) return error("Nombres y apellidos admiten hasta 80 caracteres");
  if (correo === false) return error("El correo admite hasta 120 caracteres");
  if (!nombres || !apellidos || !correo || !b.clave || !b.id_rol) return error("Completa nombres, apellidos, correo, contraseña y rol");
  if (!CORREO_RE.test(correo)) return error("El correo no es válido");
  if (typeof b.clave !== "string" || b.clave.length < 8 || b.clave.length > 128) return error("La contraseña debe tener entre 8 y 128 caracteres");
  const id_rol = idValido(b.id_rol);
  const id_area = b.id_area ? idValido(b.id_area) : null;
  if (!id_rol || (b.id_area && !id_area)) return error("Rol o área no válidos");
  const [rol, area] = await Promise.all([
    query("SELECT 1 FROM rol WHERE id_rol=$1", [id_rol]),
    id_area ? query("SELECT 1 FROM area WHERE id_area=$1", [id_area]) : Promise.resolve([1]),
  ]);
  if (!rol.length || !area.length) return error("Rol o área no válidos");
  const existe = await query("SELECT 1 FROM usuario WHERE lower(correo)=lower($1)", [correo]);
  if (existe.length) return error("Ya existe un usuario con ese correo", 409);
  const hash = await bcrypt.hash(b.clave, 10);
  try {
    const r = await query(
      `INSERT INTO usuario (id_rol,id_area,nombres,apellidos,correo,clave_hash)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id_usuario`,
      [id_rol, id_area, nombres, apellidos, correo.toLowerCase(), hash]
    );
    return NextResponse.json({ ok: true, id_usuario: r[0].id_usuario }, { status: 201 });
  } catch (e: any) {
    if (e?.code === "23505") return error("Ya existe un usuario con ese correo", 409);
    throw e;
  }
}
