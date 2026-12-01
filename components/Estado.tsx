export const ESTADO: Record<string, { t: string; fondo: string; texto: string; punto: string }> = {
  pendiente: { t: "Pendiente", fondo: "estado-pendiente", texto: "", punto: "bg-[var(--serie-pendiente)]" },
  en_curso: { t: "En curso", fondo: "estado-curso", texto: "", punto: "bg-[var(--serie-curso)]" },
  entregada: { t: "Entregada", fondo: "estado-entregada", texto: "", punto: "bg-[var(--serie-entregada)]" },
};

export function ChipEstado({ estado }: { estado: string }) {
  const e = ESTADO[estado];
  return <span className={`chip ${e.fondo} ${e.texto}`}><span className={`punto ${e.punto}`} />{e.t}</span>;
}

export function Progreso({ hechas, total }: { hechas: number; total: number }) {
  const pct = total ? Math.round((hechas / total) * 100) : 0;
  return (
    <div className="min-w-28">
      <div className="mb-1 flex justify-between text-xs text-suave"><span>{hechas}/{total} tareas</span><span>{pct}%</span></div>
      <div className="barra"><span style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
