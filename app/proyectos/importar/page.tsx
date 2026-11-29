import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirSesion } from "@/lib/auth";
import { query } from "@/lib/db";
import Cabecera from "@/components/Cabecera";
import ImportarGithub from "@/components/ImportarGithub";

export const dynamic = "force-dynamic";

export default async function Importar() {
  const s = await exigirSesion();
  if (s.rol !== "jefe_area" && s.rol !== "administrador") redirect("/proyectos");
  const jefes = s.rol === "administrador"
    ? await query<{ id_usuario: number; nombre: string }>(
      "SELECT u.id_usuario, u.nombres||' '||u.apellidos nombre FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE r.nombre='jefe_area' AND u.activo AND u.id_area IS NOT NULL ORDER BY nombre")
    : undefined;
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
  return (
    <>
      <Link href="/proyectos" className="enlace mb-3 inline-block text-sm">← Proyectos</Link>
      <Cabecera titulo="Importar desde GitHub" subtitulo="Crea un proyecto a partir de un repositorio en uso. Sus issues abiertos se convierten en tareas que tú revisas antes de guardar." />
      <ImportarGithub jefes={jefes} hoy={hoy} yo={s.id} />
    </>
  );
}
