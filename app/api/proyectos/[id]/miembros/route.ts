import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { cargarProyecto, cuerpoObjeto, error, idValido, puedeGestionar, requerir, textoValido } from "@/lib/acceso";

async function proyectoGestionable(params: Promise<{ id: string }>) {
  const a = await requerir(["jefe_area", "administrador"]);
  if ("r" in a) return { r: a.r };
  const id = idValido((await params).id);
  const p = id ? await cargarProyecto(id) : null;
  if (!p) return { r: error("Proyecto no encontrado", 404) };
  if (!puedeGestionar(a.s, p)) return { r: error("Solo el jefe del proyecto puede gestionar sus integrantes", 403) };
  return { p };
}

// RF-05: asignación de roles dentro del proyecto
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await proyectoGestionable(params);
  if ("r" in g) return g.r;
  const p = g.p;
  const b = await cuerpoObjeto(req);
  if (!b) return error("Solicitud no válida");
  const id_usuario = idValido(b.id_usuario);
  const rol = textoValido(b.rol_en_proyecto, 60);
  if (rol === false) return error("El rol en el proyecto admite hasta 60 caracteres");
  if (!id_usuario || !rol) return error("Elige al usuario y escribe su rol en el proyecto");
  const u = await query<any>(
    "SELECT r.nombre AS rol FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE u.id_usuario=$1 AND u.activo",
    [id_usuario]
  );
  if (!u.length) return error("El usuario no existe o está inactivo", 404);
  if (u[0].rol !== "colaborador") return error("Solo se pueden asignar colaboradores");
  await query(
    `INSERT INTO proyecto_miembro (id_proyecto,id_usuario,rol_en_proyecto) VALUES ($1,$2,$3)
     ON CONFLICT (id_proyecto,id_usuario) DO UPDATE SET rol_en_proyecto=EXCLUDED.rol_en_proyecto`,
    [p.id_proyecto, id_usuario, rol]
  );
  return NextResponse.json({ ok: true }, { status: 201 });
}

// Retira a un integrante. Si tiene tareas sin entregar, primero deben reasignarse.
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await proyectoGestionable(params);
  if ("r" in g) return g.r;
  const p = g.p;
  const b = await cuerpoObjeto(req);
  const id_usuario = idValido(b?.id_usuario ?? new URL(req.url).searchParams.get("id_usuario"));
  if (!id_usuario) return error("Elige al integrante que quieres retirar");
  if (id_usuario === p.id_jefe) return error("El jefe del proyecto no puede retirarse; cambia primero el jefe", 409);
  const abiertas = await query<{ n: number }>(
    "SELECT count(*)::int n FROM tarea WHERE id_proyecto=$1 AND id_responsable=$2 AND estado<>'entregada'", [p.id_proyecto, id_usuario]);
  if (abiertas[0].n) return error(`Tiene ${abiertas[0].n} tarea(s) sin entregar. Reasígnalas antes de retirarlo.`, 409);
  const r = await query("DELETE FROM proyecto_miembro WHERE id_proyecto=$1 AND id_usuario=$2 RETURNING 1", [p.id_proyecto, id_usuario]);
  if (!r.length) return error("El usuario no pertenece al proyecto", 404);
  return NextResponse.json({ ok: true });
}
