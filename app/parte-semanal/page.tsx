import Link from "next/link";
import { exigirSesion } from "@/lib/auth";
import { estadoClaude } from "@/lib/claude.mjs";
import { parteSemanal } from "@/lib/parte-semanal";
import Cabecera from "@/components/Cabecera";
import Ayuda from "@/components/Ayuda";
import RedaccionParte from "@/components/RedaccionParte";
import Imprimir from "@/components/Imprimir";

export const dynamic = "force-dynamic";
const f = (s: string) => s.split("-").reverse().join("/");
const COLOR: Record<string, string> = { rojo: "bg-rose-50 text-rose-800", ambar: "bg-amber-50 text-amber-900" };

export default async function ParteSemanal() {
  const s = await exigirSesion(["gerencia", "administrador", "jefe_area"]);
  const parte = await parteSemanal(s);
  const ia = estadoClaude().configurada;
  const puedeIA = s.rol === "gerencia" || s.rol === "jefe_area";
  return (
    <div className="space-y-5">
      <Cabecera titulo="Parte semanal" subtitulo={`Semana del ${f(parte.desde)} al ${f(parte.hasta)} · ${parte.proyectos.length} ${parte.proyectos.length === 1 ? "proyecto" : "proyectos"}`}><Imprimir /></Cabecera>
      {!parte.proyectos.length && <div className="empty-state"><h3 className="font-semibold">No hay proyectos activos esta semana</h3><p className="mt-2 text-sm text-suave">Los proyectos cerrados antes de esta semana no aparecen en el parte.</p></div>}
      {parte.proyectos.map(p => (
        <section key={p.id_proyecto} className="panel parte-proyecto" aria-labelledby={`parte-${p.id_proyecto}`}>
          <div className="panel-cab flex-wrap gap-3">
            <div className="min-w-0">
              <h2 id={`parte-${p.id_proyecto}`} className="panel-tit"><Link className="enlace" href={`/proyectos/${p.id_proyecto}`}>{p.nombre}</Link></h2>
              <p className="chart-description">{p.estado === "entregada" ? "Cerrado esta semana" : p.dias_restantes < 0 ? `Plazo vencido hace ${-p.dias_restantes} días` : `Entrega el ${f(p.fecha_entrega)} · faltan ${p.dias_restantes} días`}</p>
            </div>
            <div className="w-40"><div className="barra"><span style={{ width: `${p.avance}%` }} /></div><p className="mt-1 text-right text-xs text-suave">{p.entregadas}/{p.total} tareas · {p.avance} %</p></div>
          </div>
          <div className="panel-cuerpo space-y-5">
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-suave">Entregadas en la semana</dt><dd className="text-xl font-semibold">{p.entregadas_semana.length}</dd></div>
              <div><dt className="text-xs text-suave">Reportes en la semana</dt><dd className="text-xl font-semibold">{p.reportes_semana}</dd></div>
              <div><dt className="text-xs text-suave">Alertas nuevas / abiertas</dt><dd className="text-xl font-semibold">{p.alertas.nuevas} / {p.alertas.abiertas}</dd></div>
              <div><dt className="flex items-center gap-1 text-xs text-suave">Semáforo<Ayuda>Tareas abiertas según el semáforo predictivo: atrasará, en riesgo, a tiempo y sin datos.</Ayuda></dt>
                <dd className="mt-1 flex flex-wrap gap-1 text-xs"><span className="chip bg-rose-50 text-rose-800">{p.semaforo.rojo} rojo</span><span className="chip bg-amber-50 text-amber-900">{p.semaforo.ambar} ámbar</span><span className="chip bg-emerald-50 text-emerald-800">{p.semaforo.verde} verde</span>{p.semaforo.gris > 0 && <span className="chip bg-slate-100 text-slate-600">{p.semaforo.gris} sin datos</span>}</dd></div>
            </dl>
            <div className="grid gap-5 lg:grid-cols-2">
              <div><h3 className="text-sm font-semibold">Logros</h3>
                {p.entregadas_semana.length ? <ul className="mt-2 space-y-1 text-sm">{p.entregadas_semana.map((e, i) => <li key={i}>✓ {e.titulo} <span className="text-xs text-suave">· {e.responsable} · {f(e.fecha)}{e.a_tiempo ? "" : " · fuera de plazo"}</span></li>)}</ul> : <p className="mt-2 text-sm text-suave">Sin entregas esta semana.</p>}</div>
              <div><h3 className="text-sm font-semibold">Riesgos</h3>
                {p.riesgos.length ? <ul className="mt-2 space-y-2 text-sm">{p.riesgos.slice(0, 6).map(r => <li key={r.id_tarea}><span className={`chip mr-1 ${COLOR[r.color]}`}>{r.color === "rojo" ? "Atrasará" : "En riesgo"}</span>{r.titulo} <span className="text-xs text-suave">· {r.responsable}</span><span className="block text-xs text-suave">{r.motivo}</span></li>)}</ul> : <p className="mt-2 text-sm text-suave">Ninguna tarea en riesgo.</p>}</div>
              <div><h3 className="text-sm font-semibold">Próximas entregas (7 días)</h3>
                {p.proximas.length ? <ul className="mt-2 space-y-1 text-sm">{p.proximas.map((x, i) => <li key={i}>{f(x.fecha_entrega)} · {x.titulo} <span className="text-xs text-suave">· {x.responsable}</span></li>)}</ul> : <p className="mt-2 text-sm text-suave">Sin entregas en los próximos 7 días.</p>}</div>
              <div><h3 className="text-sm font-semibold">Sin reportes esta semana</h3>
                {p.sin_reportes.length ? <ul className="mt-2 space-y-1 text-sm">{p.sin_reportes.map((x, i) => <li key={i}>{x.titulo} <span className="text-xs text-suave">· {x.responsable}</span></li>)}</ul> : <p className="mt-2 text-sm text-suave">Todas las tareas abiertas tienen reportes.</p>}</div>
            </div>
            <RedaccionParte proyecto={p.id_proyecto} disponible={ia && p.ultimos_reportes.length > 0} puedePedir={puedeIA} />
          </div>
        </section>
      ))}
    </div>
  );
}
