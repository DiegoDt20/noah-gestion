"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Formulario from "./Formulario";
import Modal from "./Modal";
import Icono from "./Icono";

type Opcion = { id_usuario: number; nombre: string };

/** Editar datos, plazo y estado del proyecto. El cambio de jefe solo aparece para el administrador. */
export function EditarProyecto({ p, jefes }: {
  p: { id_proyecto: number; nombre: string; descripcion: string | null; fecha_inicio: string; fecha_entrega: string; estado: string; id_jefe: number };
  jefes?: Opcion[];
}) {
  const id = `proyecto-${p.id_proyecto}`;
  return (
    <Modal boton="Editar proyecto" titulo="Editar proyecto" icono="editar" suave>
      <Formulario url={`/api/proyectos/${p.id_proyecto}`} metodo="PATCH" boton="Guardar cambios">
        <div><label htmlFor={`${id}-nombre`} className="etiqueta">Nombre</label><input id={`${id}-nombre`} name="nombre" required maxLength={120} defaultValue={p.nombre} className="campo" /></div>
        <div><label htmlFor={`${id}-descripcion`} className="etiqueta">Descripción</label><textarea id={`${id}-descripcion`} name="descripcion" rows={3} maxLength={4000} defaultValue={p.descripcion ?? ""} className="campo" /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor={`${id}-inicio`} className="etiqueta">Inicio</label><input id={`${id}-inicio`} name="fecha_inicio" type="date" required defaultValue={p.fecha_inicio} className="campo" /></div>
          <div><label htmlFor={`${id}-entrega`} className="etiqueta">Entrega</label><input id={`${id}-entrega`} name="fecha_entrega" type="date" required defaultValue={p.fecha_entrega} className="campo" /></div>
        </div>
        <div><label htmlFor={`${id}-estado`} className="etiqueta">Estado</label>
          <select id={`${id}-estado`} name="estado" defaultValue={p.estado} className="campo">
            <option value="pendiente">Pendiente</option><option value="en_curso">En curso</option><option value="entregada">Cerrado (entregado)</option>
          </select>
          <p className="mt-1 text-xs text-suave">Para cerrarlo, todas las tareas deben estar entregadas. Un proyecto cerrado no admite cambios hasta reabrirlo.</p>
        </div>
        {jefes && <div><label htmlFor={`${id}-jefe`} className="etiqueta">Jefe del proyecto</label>
          <select id={`${id}-jefe`} name="id_jefe" defaultValue={String(p.id_jefe)} className="campo">{jefes.map(j => <option key={j.id_usuario} value={j.id_usuario}>{j.nombre}</option>)}</select></div>}
      </Formulario>
    </Modal>
  );
}

/** Reasignar responsable, mover la fecha o corregir los datos de una tarea. */
export function EditarTarea({ t, miembros, inicio, fin, github = false }: {
  t: { id_tarea: number; titulo: string; descripcion: string | null; rol_asignado: string; fecha_entrega: string; id_responsable: number; github_issue?: number | null };
  miembros: Opcion[]; inicio: string; fin: string; github?: boolean;
}) {
  const id = `tarea-${t.id_tarea}`;
  return (
    <Modal boton="Editar" titulo={`Editar: ${t.titulo}`} icono="editar" suave>
      <Formulario url={`/api/tareas/${t.id_tarea}`} metodo="PATCH" boton="Guardar cambios">
        <div><label htmlFor={`${id}-titulo`} className="etiqueta">Título</label><input id={`${id}-titulo`} name="titulo" required maxLength={150} defaultValue={t.titulo} className="campo" /></div>
        <div><label htmlFor={`${id}-descripcion`} className="etiqueta">Descripción</label><textarea id={`${id}-descripcion`} name="descripcion" rows={2} maxLength={4000} defaultValue={t.descripcion ?? ""} className="campo" /></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label htmlFor={`${id}-resp`} className="etiqueta">Responsable</label><select id={`${id}-resp`} name="id_responsable" defaultValue={String(t.id_responsable)} className="campo">{miembros.map(m => <option key={m.id_usuario} value={m.id_usuario}>{m.nombre}</option>)}</select></div>
          <div><label htmlFor={`${id}-rol`} className="etiqueta">Rol asignado</label><input id={`${id}-rol`} name="rol_asignado" required maxLength={60} defaultValue={t.rol_asignado} className="campo" /></div>
          <div><label htmlFor={`${id}-fecha`} className="etiqueta">Entrega</label><input id={`${id}-fecha`} name="fecha_entrega" type="date" required min={inicio} max={fin} defaultValue={t.fecha_entrega} className="campo" /></div>
        </div>
        {github && <div><label htmlFor={`${id}-issue`} className="etiqueta">Issue de GitHub (opcional)</label><input id={`${id}-issue`} name="github_issue" inputMode="numeric" pattern="#?[0-9]{1,10}" placeholder="Ej. 42" defaultValue={t.github_issue ?? ""} className="campo" /><p className="mt-1 text-xs text-suave">Número del issue del repositorio del proyecto. Déjalo vacío para quitar el vínculo.</p></div>}
        <p className="text-xs text-suave">Cada cambio de responsable, fecha o issue queda registrado en el historial de la tarea.</p>
      </Formulario>
    </Modal>
  );
}

/** Retira a un integrante; la API exige reasignar antes sus tareas abiertas. */
export function RetirarMiembro({ proyecto, id_usuario, nombre }: { proyecto: number; id_usuario: number; nombre: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState<{ cargando?: boolean; error?: string }>({});
  async function retirar() {
    if (!confirm(`¿Retirar a ${nombre} del proyecto?`)) return;
    setEstado({ cargando: true });
    try {
      const r = await fetch(`/api/proyectos/${proyecto}/miembros`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_usuario }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEstado({ error: d.error || "No se pudo retirar" }); return; }
      setEstado({}); router.refresh();
    } catch { setEstado({ error: "No se pudo conectar" }); }
  }
  return (
    <span className="ml-auto flex shrink-0 flex-col items-end">
      <button type="button" className="row-action" onClick={retirar} disabled={estado.cargando} aria-label={`Retirar a ${nombre}`} title="Retirar del proyecto"><Icono nombre="cerrar" /></button>
      {estado.error && <span role="alert" className="mt-1 max-w-48 text-right text-[11px] leading-4 text-red-700">{estado.error}</span>}
    </span>
  );
}
