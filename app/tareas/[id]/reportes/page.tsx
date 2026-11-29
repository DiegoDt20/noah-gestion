import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { exigirSesion } from "@/lib/auth";
import { ESTADO_TEXTO, fmt } from "@/lib/acceso";
import { query } from "@/lib/db";
import { reportesDeTarea, seguimientoDeTarea, tareaParaReportes } from "@/lib/reportes";
import ReporteForm from "@/components/ReporteForm";
import Cabecera from "@/components/Cabecera";
import HistorialReportes from "@/components/HistorialReportes";
import { Anillo } from "@/components/Graficos";
import Icono from "@/components/Icono";

export const dynamic = "force-dynamic";
export default async function Reportes({ params }: { params: Promise<{ id:string }> }) {
  const s = await exigirSesion();
  const id=Number((await params).id);
  if(!Number.isSafeInteger(id) || id<=0) notFound();
  const tarea=await tareaParaReportes(s,id);
  if(!tarea) notFound();
  const reportes=await reportesDeTarea(id);
  const seguimiento=await seguimientoDeTarea(id,tarea.id_responsable);
  const editable=s.rol==="colaborador" && tarea.id_responsable===s.id;
  // Historial unificado: estados (RF-06) y reasignaciones, fechas y datos (historial_tarea).
  const cambios=await query<{fecha:string;usuario:string;texto:string}>(
    `SELECT to_char(fecha_hora,'DD/MM/YYYY HH24:MI') fecha, usuario, texto FROM (
       SELECT h.fecha_hora, u.nombres||' '||u.apellidos usuario,
              'Estado: '||h.estado_anterior||' → '||h.estado_nuevo texto, h.id_historial orden
         FROM historial_estado h JOIN usuario u ON u.id_usuario=h.id_usuario WHERE h.id_tarea=$1
       UNION ALL
       SELECT h.fecha_hora, u.nombres||' '||u.apellidos,
              CASE h.campo
                WHEN 'responsable' THEN 'Responsable: '||COALESCE(ra.nombres||' '||ra.apellidos,'—')||' → '||COALESCE(rn.nombres||' '||rn.apellidos,'—')
                WHEN 'fecha_entrega' THEN 'Fecha de entrega: '||to_char(h.valor_anterior::date,'DD/MM/YYYY')||' → '||to_char(h.valor_nuevo::date,'DD/MM/YYYY')
                WHEN 'titulo' THEN 'Título: '||COALESCE(h.valor_anterior,'—')||' → '||COALESCE(h.valor_nuevo,'—')
                WHEN 'rol_asignado' THEN 'Rol: '||COALESCE(h.valor_anterior,'—')||' → '||COALESCE(h.valor_nuevo,'—')
                WHEN 'github_issue' THEN 'Issue de GitHub: '||COALESCE('#'||h.valor_anterior,'sin vínculo')||' → '||COALESCE('#'||h.valor_nuevo,'sin vínculo')
                ELSE 'Descripción actualizada' END, h.id_cambio
         FROM historial_tarea h JOIN usuario u ON u.id_usuario=h.id_usuario
         LEFT JOIN usuario ra ON h.campo='responsable' AND ra.id_usuario=h.valor_anterior::int
         LEFT JOIN usuario rn ON h.campo='responsable' AND rn.id_usuario=h.valor_nuevo::int
        WHERE h.id_tarea=$1) x ORDER BY fecha_hora DESC, orden DESC LIMIT 50`,[id]);
  const estadoLegible=(t:string)=>t.replace(/(pendiente|en_curso|entregada)/g,e=>ESTADO_TEXTO[e]??e);
  return <>
    <Link href={s.rol==="colaborador" ? "/mis-tareas" : `/proyectos/${tarea.id_proyecto}`} className="enlace mb-3 inline-block text-sm">← Volver a {s.rol==="colaborador" ? "mis tareas" : "proyecto"}</Link>
    <Cabecera titulo={tarea.titulo} subtitulo={`${tarea.proyecto} · ${tarea.responsable}`}><Anillo valor={reportes[0]?.porcentaje_avance ?? 0} tam={76} grosor={9}/></Cabecera>
    <div className="mb-6 grid gap-3 sm:grid-cols-3">
      <div className="report-checkpoint"><Icono nombre={seguimiento.inicio_registrado?"check":"reloj"}/><p className="text-xs text-suave">Inicio de hoy</p><p className="mt-1 font-semibold">{seguimiento.inicio_registrado ? "Registrado" : "Pendiente"}</p></div>
      <div className="report-checkpoint"><Icono nombre={seguimiento.cierre_registrado?"check":"reloj"}/><p className="text-xs text-suave">Cierre de hoy</p><p className="mt-1 font-semibold">{seguimiento.cierre_registrado ? "Registrado" : "Pendiente"}</p></div>
      <div className="report-checkpoint"><Icono nombre="calendario"/><p className="text-xs text-suave">Cada 3 días</p><p className="mt-1 font-semibold">{seguimiento.periodico_habilitado ? "Pendiente" : "Próximo: " + fmt(seguimiento.proximo_periodico)}</p>{seguimiento.periodico_habilitado && <p className="mt-1 text-xs text-suave">Corresponde desde el {fmt(seguimiento.proximo_periodico)}</p>}</div>
    </div>
    <div className={`grid items-start gap-6 ${editable ? "xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" : ""}`}>
      {editable && <section className="panel"><div className="panel-cab"><h2 className="panel-tit">Registrar reporte</h2></div><div className="panel-cuerpo"><ReporteForm id={id} seguimiento={seguimiento} avance={reportes[0]?.porcentaje_avance ?? 0} /></div></section>}
      <HistorialReportes reportes={reportes} />
    </div>
    <section className="panel mt-6" aria-labelledby="cambios-tarea">
      <div className="panel-cab"><h2 id="cambios-tarea" className="panel-tit">Cambios de la tarea <small>{cambios.length}</small></h2></div>
      {cambios.length === 0 ? <p className="p-5 text-sm text-suave">Todavía no hay cambios de estado, responsable o fecha.</p> :
        <ol className="divide-y divide-linea">{cambios.map((c,i)=><li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-3 text-sm"><span className="font-medium">{estadoLegible(c.texto)}</span><span className="text-xs text-suave">{c.usuario} · {c.fecha}</span></li>)}</ol>}
    </section>
  </>;
}
