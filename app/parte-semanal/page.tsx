import Link from "next/link";
import { exigirSesion } from "@/lib/auth";
import { estadoClaude } from "@/lib/claude.mjs";
import { parteSemanal } from "@/lib/parte-semanal";
import Cabecera from "@/components/Cabecera";
import Icono from "@/components/Icono";
import RedaccionParte from "@/components/RedaccionParte";
import Imprimir from "@/components/Imprimir";
import { AnillosActividad, Segmentos } from "@/components/Graficos";

export const dynamic = "force-dynamic";
const f = (s: string) => s.split("-").reverse().join("/");
const pct = (n: number, t: number) => (t ? Math.round((n / t) * 100) : 100);

export default async function ParteSemanal() {
  const s = await exigirSesion(["gerencia", "administrador", "jefe_area"]);
  const parte = await parteSemanal(s);
  const ia = estadoClaude().configurada;
  const puedeIA = ["gerencia", "administrador", "jefe_area"].includes(s.rol);
  const ps = parte.proyectos;
  const total = {
    entregadas: ps.reduce((n, p) => n + p.entregadas_semana.length, 0),
    reportes: ps.reduce((n, p) => n + p.reportes_semana, 0),
    riesgo: ps.reduce((n, p) => n + p.semaforo.rojo + p.semaforo.ambar, 0),
    alertas: ps.reduce((n, p) => n + p.alertas.abiertas, 0),
  };
  return (
    <div>
      <Cabecera titulo="Parte semanal" subtitulo={`Del ${f(parte.desde)} al ${f(parte.hasta)}`}><Imprimir /></Cabecera>
      {!ps.length ? <div className="panel empty-state"><h2 className="font-semibold">No hay proyectos activos esta semana</h2><p className="mt-2 text-sm text-suave">Los proyectos cerrados antes de esta semana no aparecen en el parte.</p></div> : <>
        <section className="parte-resumen" aria-label="Resumen de la semana">
          <div className="parte-kpi kpi-marca"><span><Icono nombre="proyectos" /></span><div><strong>{ps.length}</strong><small>{ps.length === 1 ? "Proyecto en el parte" : "Proyectos en el parte"}</small></div></div>
          <div className="parte-kpi kpi-exito"><span><Icono nombre="check" /></span><div><strong>{total.entregadas}</strong><small>Tareas entregadas</small></div></div>
          <div className="parte-kpi kpi-marca"><span><Icono nombre="reportes" /></span><div><strong>{total.reportes}</strong><small>Reportes de avance</small></div></div>
          <div className={`parte-kpi ${total.riesgo ? "kpi-critico" : "kpi-exito"}`}><span><Icono nombre="alerta" /></span><div><strong>{total.riesgo}</strong><small>Tareas en riesgo</small></div></div>
        </section>

        <div className="space-y-5">
          {ps.map(p => {
            const abiertas = p.semaforo.verde + p.semaforo.ambar + p.semaforo.rojo + p.semaforo.gris;
            const conReporte = Math.max(0, abiertas - p.sin_reportes.length);
            const estado = p.estado === "entregada" ? { t: "Cerrado esta semana", c: "semaforo-verde" }
              : p.dias_restantes < 0 ? { t: `Plazo vencido hace ${-p.dias_restantes} días`, c: "semaforo-rojo" }
              : { t: `Faltan ${p.dias_restantes} días`, c: p.dias_restantes <= 7 ? "semaforo-ambar" : "semaforo-gris" };
            return (
              <section key={p.id_proyecto} className="panel parte-proyecto" aria-labelledby={`parte-${p.id_proyecto}`}>
                <div className="parte-cab">
                  <div className="min-w-0">
                    <h2 id={`parte-${p.id_proyecto}`}><Link href={`/proyectos/${p.id_proyecto}`}>{p.nombre}</Link></h2>
                    <p>Entrega el {f(p.fecha_entrega)} · {p.entregadas} de {p.total} tareas entregadas</p>
                  </div>
                  <span className={`chip parte-estado ${estado.c}`}>{estado.t}</span>
                </div>
                <div className="px-6 pb-5">
                  <AnillosActividad titulo={p.nombre} tam={132} anillos={[
                    { id: "avance", nombre: "Avance", valor: p.avance, detalle: `${p.entregadas} de ${p.total} tareas entregadas`, color: "var(--serie-entregada)" },
                    { id: "reportes", nombre: "Con reportes esta semana", valor: pct(conReporte, abiertas), detalle: `${conReporte} de ${abiertas} tareas abiertas`, color: "var(--serie-curso)" },
                    { id: "tiempo", nombre: "A tiempo", valor: abiertas ? Math.round((p.semaforo.verde / abiertas) * 100) : 100, detalle: [p.semaforo.rojo + p.semaforo.ambar ? `${p.semaforo.rojo + p.semaforo.ambar} en riesgo` : "", p.semaforo.gris ? `${p.semaforo.gris} sin datos` : ""].filter(Boolean).join(" · ") || "Todas a tiempo", color: "var(--serie-pendiente)" },
                  ]} />
                </div>
                <div className="parte-kpis">
                  <div className="parte-kpi kpi-exito"><span><Icono nombre="check" /></span><div><strong>{p.entregadas_semana.length}</strong><small>Entregadas</small></div></div>
                  <div className="parte-kpi kpi-marca"><span><Icono nombre="reportes" /></span><div><strong>{p.reportes_semana}</strong><small>Reportes</small></div></div>
                  <div className={`parte-kpi ${p.alertas.abiertas ? "kpi-critico" : "kpi-exito"}`}><span><Icono nombre="alerta" /></span><div><strong>{p.alertas.abiertas}</strong><small>{p.alertas.nuevas ? `Alertas abiertas · ${p.alertas.nuevas} nuevas` : "Alertas abiertas"}</small></div></div>
                  <div className="parte-kpi kpi-aviso"><span><Icono nombre="calendario" /></span><div><strong>{p.proximas.length}</strong><small>Entregas en 7 días</small></div></div>
                </div>
                {abiertas > 0 && <div className="parte-semaforo">
                  <h3>Semáforo de las {abiertas} tareas abiertas</h3>
                  <Segmentos etiqueta="Semáforo" datos={[
                    { id: "rojo", nombre: "Atrasará", valor: p.semaforo.rojo, color: "var(--estado-critico)" },
                    { id: "ambar", nombre: "En riesgo", valor: p.semaforo.ambar, color: "var(--estado-aviso)" },
                    { id: "verde", nombre: "A tiempo", valor: p.semaforo.verde, color: "var(--estado-bien)" },
                    { id: "gris", nombre: "Sin datos", valor: p.semaforo.gris, color: "var(--tenue)" },
                  ]} />
                </div>}
                <div className="parte-bloques">
                  <div className="parte-bloque"><h3>Logros de la semana</h3>
                    {p.entregadas_semana.length ? <ul>{p.entregadas_semana.map((e, i) => <li key={i}><i style={{ background: "var(--serie-entregada)" }} /><div>{e.titulo}<small>{e.responsable} · {f(e.fecha)}{e.a_tiempo ? "" : " · fuera de plazo"}</small></div></li>)}</ul> : <p className="vacio">Sin entregas esta semana.</p>}</div>
                  <div className="parte-bloque"><h3>Riesgos</h3>
                    {p.riesgos.length ? <ul>{p.riesgos.slice(0, 5).map(r => <li key={r.id_tarea}><i style={{ background: r.color === "rojo" ? "var(--estado-critico)" : "var(--estado-aviso)" }} /><div><span className={`chip mr-1.5 ${r.color === "rojo" ? "semaforo-rojo" : "semaforo-ambar"}`}>{r.color === "rojo" ? "Atrasará" : "En riesgo"}</span>{r.titulo}<small>{r.responsable} · {r.motivo}</small></div></li>)}</ul> : <p className="vacio">Ninguna tarea en riesgo.</p>}</div>
                  <div className="parte-bloque"><h3>Próximas entregas</h3>
                    {p.proximas.length ? <ul>{p.proximas.map((x, i) => <li key={i}><i style={{ background: "var(--serie-curso)" }} /><div>{x.titulo}<small>{x.responsable} · {f(x.fecha_entrega)}</small></div></li>)}</ul> : <p className="vacio">Sin entregas en los próximos 7 días.</p>}</div>
                  <div className="parte-bloque"><h3>Sin reportes esta semana</h3>
                    {p.sin_reportes.length ? <ul>{p.sin_reportes.map((x, i) => <li key={i}><i style={{ background: "var(--tenue)" }} /><div>{x.titulo}<small>{x.responsable}</small></div></li>)}</ul> : <p className="vacio">Todas las tareas abiertas tienen reportes.</p>}</div>
                </div>
                <div className="parte-ia"><RedaccionParte proyecto={p.id_proyecto} disponible={ia && p.ultimos_reportes.length > 0} puedePedir={puedeIA} motivo={!ia ? "Disponible cuando se active Claude (ANTHROPIC_API_KEY)." : "No hay reportes esta semana para redactar el resumen."} /></div>
              </section>
            );
          })}
        </div>
      </>}
    </div>
  );
}
