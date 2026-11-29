"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Icono from "@/components/Icono";

const NOMBRES_ROL: Record<string, string> = { administrador: "Administrador", gerencia: "Gerencia", jefe_area: "Jefe de área", colaborador: "Colaborador" };

export default function FilaUsuario({ u, roles, areas }: { u: any; roles: any[]; areas: any[] }) {
  const router = useRouter();
  const inicial = { nombres: u.nombres, apellidos: u.apellidos, correo: u.correo, github: u.github_login ?? "", rol: String(u.id_rol), area: u.id_area ? String(u.id_area) : "", activo: Boolean(u.activo) };
  const [f, setF] = useState(inicial);
  const [clave, setClave] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const cambia = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));

  const cambios: Record<string, unknown> = {};
  if (f.nombres.trim() !== inicial.nombres) cambios.nombres = f.nombres;
  if (f.apellidos.trim() !== inicial.apellidos) cambios.apellidos = f.apellidos;
  if (f.correo.trim().toLowerCase() !== inicial.correo.toLowerCase()) cambios.correo = f.correo;
  if (f.github.trim().replace(/^@/, "") !== inicial.github) cambios.github_login = f.github;
  if (f.rol !== inicial.rol) cambios.id_rol = Number(f.rol);
  if (f.area !== inicial.area) cambios.id_area = f.area || null;
  if (f.activo !== inicial.activo) cambios.activo = f.activo;
  if (clave) cambios.clave = clave;
  const modificado = Object.keys(cambios).length > 0;
  const cierraSesion = "id_rol" in cambios || cambios.activo === false || "clave" in cambios;

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (guardando || !modificado) return;
    setGuardando(true); setMsg(null);
    try {
      const r = await fetch(`/api/usuarios/${u.id_usuario}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cambios) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ t: d.error || "No se pudo guardar", ok: false }); return; }
      setClave("");
      setMsg({ t: cierraSesion ? "Cambios guardados. Sus sesiones abiertas se cerraron." : "Cambios guardados", ok: true });
      router.refresh();
    } catch {
      setMsg({ t: "No se pudo conectar. Conservamos tus cambios para volver a intentarlo.", ok: false });
    } finally { setGuardando(false); }
  }

  const id = `usuario-${u.id_usuario}`;
  return (
    <article className="user-card">
      <div className="flex items-start gap-3">
        <span className="person-avatar" aria-hidden="true">{u.nombres[0]}{u.apellidos[0]}</span>
        <div className="min-w-0"><h2 className="font-semibold">{u.nombres} {u.apellidos}</h2><p className="mt-1 break-all text-xs text-suave">{u.correo}</p></div>
        <span className={`chip ml-auto ${u.activo ? "bg-teal-50 text-teal-800" : "bg-slate-100 text-slate-700"}`}>{u.activo ? "Activo" : "Inactivo"}</span>
      </div>
      <p className="user-card-rol">{NOMBRES_ROL[roles.find(r => r.id_rol === u.id_rol)?.nombre] || "Sin rol"} · {areas.find(a => a.id_area === u.id_area)?.nombre || "Sin área"}</p>
      <details className="user-editar">
        <summary><Icono nombre="editar" />Editar usuario</summary>
        <form onSubmit={guardar} className="mt-4 space-y-4" aria-label={`Editar a ${u.nombres} ${u.apellidos}`} aria-busy={guardando}>
          <fieldset disabled={guardando} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block" htmlFor={`${id}-nombres`}><span className="etiqueta">Nombres</span><input id={`${id}-nombres`} required maxLength={80} value={f.nombres} onChange={e => cambia("nombres", e.target.value)} className="campo" /></label>
              <label className="block" htmlFor={`${id}-apellidos`}><span className="etiqueta">Apellidos</span><input id={`${id}-apellidos`} required maxLength={80} value={f.apellidos} onChange={e => cambia("apellidos", e.target.value)} className="campo" /></label>
            </div>
            <label className="block" htmlFor={`${id}-correo`}><span className="etiqueta">Correo</span><input id={`${id}-correo`} type="email" required maxLength={120} value={f.correo} onChange={e => cambia("correo", e.target.value)} className="campo" /></label>
            <label className="block" htmlFor={`${id}-github`}><span className="etiqueta">Usuario de GitHub (opcional)</span><input id={`${id}-github`} maxLength={40} autoComplete="off" spellCheck={false} value={f.github} onChange={e => cambia("github", e.target.value)} placeholder="ej. ana-torres" className="campo" /><span className="mt-1 block text-xs text-suave">Sirve para sugerirle los issues que tiene asignados en GitHub.</span></label>
            <label className="block" htmlFor={`${id}-rol`}><span className="etiqueta">Rol</span><select id={`${id}-rol`} value={f.rol} onChange={e => cambia("rol", e.target.value)} className="campo">{roles.map(r => <option key={r.id_rol} value={r.id_rol}>{NOMBRES_ROL[r.nombre] || r.nombre}</option>)}</select></label>
            <label className="block" htmlFor={`${id}-area`}><span className="etiqueta">Área</span><select id={`${id}-area`} value={f.area} onChange={e => cambia("area", e.target.value)} className="campo"><option value="">Sin área</option>{areas.map(a => <option key={a.id_area} value={a.id_area}>{a.nombre}</option>)}</select></label>
            <details className="password-disclosure"><summary>Restablecer contraseña</summary><label className="mt-3 block" htmlFor={`${id}-clave`}><span className="etiqueta">Nueva contraseña (mínimo 8 caracteres)</span><input id={`${id}-clave`} type="password" autoComplete="new-password" minLength={8} maxLength={128} value={clave} onChange={e => setClave(e.target.value)} placeholder="Dejar vacío para conservar" className="campo" /></label></details>
            <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-marca" checked={f.activo} onChange={e => cambia("activo", e.target.checked)} />Usuario activo</label>
            {cierraSesion && <p className="text-xs leading-5 text-suave">Al guardar, se cerrarán las sesiones abiertas de este usuario.</p>}
            <button type="submit" disabled={!modificado || guardando} className="btn w-full">{guardando ? "Guardando…" : modificado ? "Guardar cambios" : "Sin cambios"}</button>
          </fieldset>
          {msg && <p role={msg.ok ? "status" : "alert"} className={`text-xs leading-5 ${msg.ok ? "text-emerald-800" : "text-red-700"}`}>{msg.t}</p>}
        </form>
      </details>
    </article>
  );
}
