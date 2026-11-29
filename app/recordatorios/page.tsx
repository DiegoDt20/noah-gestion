import { redirect } from "next/navigation";
import { exigirSesion } from "@/lib/auth";
import Cabecera from "@/components/Cabecera";
import RecordatoriosPanel from "@/components/RecordatoriosPanel";
export const dynamic = "force-dynamic";
export default async function Recordatorios() {
  const s = await exigirSesion();
  return <><Cabecera titulo="Recordatorios"/><RecordatoriosPanel colaborador={s.rol==="colaborador"}/></>;
}
