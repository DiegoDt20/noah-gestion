"use client";
import { useEffect, useState } from "react";
import Icono from "./Icono";

const b64aBytes = (b64: string) => { const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, c => c.charCodeAt(0)); };

/** Registra el service worker (app instalable y notificaciones). Se monta una vez en la navegación. */
export function RegistroApp() {
  useEffect(() => { if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []);
  return null;
}

type Estado = "cargando" | "no-soportado" | "sin-servidor" | "bloqueadas" | "activas" | "inactivas";

/** Activa o desactiva las notificaciones push en este navegador y permite enviar una prueba. */
export default function Notificaciones() {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [clave, setClave] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setEstado("no-soportado");
      const r = await fetch("/api/notificaciones", { cache: "no-store" }).then(x => x.json()).catch(() => ({}));
      if (!r.clave_publica) return setEstado("sin-servidor");
      setClave(r.clave_publica);
      if (Notification.permission === "denied") return setEstado("bloqueadas");
      const reg = await navigator.serviceWorker.register("/sw.js");
      setEstado((await reg.pushManager.getSubscription()) ? "activas" : "inactivas");
    })().catch(() => setEstado("no-soportado"));
  }, []);

  async function activar() {
    if (!clave) return;
    setOcupado(true); setMsg(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") { setEstado("bloqueadas"); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(clave) });
      const r = await fetch("/api/notificaciones", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await sub.unsubscribe().catch(() => {}); setMsg({ t: d.error || "No se pudieron activar", ok: false }); return; }
      setEstado("activas"); setMsg({ t: "Listo: recibirás recordatorios y avisos de riesgo aunque la app esté cerrada.", ok: true });
    } catch { setMsg({ t: "No se pudieron activar las notificaciones en este navegador.", ok: false }); }
    finally { setOcupado(false); }
  }
  async function desactivar() {
    setOcupado(true); setMsg(null);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) { await fetch("/api/notificaciones", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      setEstado("inactivas"); setMsg({ t: "Notificaciones desactivadas en este navegador.", ok: true });
    } catch { setMsg({ t: "No se pudieron desactivar.", ok: false }); }
    finally { setOcupado(false); }
  }
  async function probar() {
    setOcupado(true); setMsg(null);
    const r = await fetch("/api/notificaciones/prueba", { method: "POST" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setMsg(r?.ok ? { t: "Notificación de prueba enviada.", ok: true } : { t: d?.error || "No se pudo enviar la prueba.", ok: false });
    setOcupado(false);
  }

  const texto: Record<Estado, string> = {
    "cargando": "", "no-soportado": "Este navegador no admite notificaciones. En iPhone, primero instala la app («Agregar a inicio»).",
    "sin-servidor": "Las notificaciones aún no están configuradas en el servidor.", "bloqueadas": "Las notificaciones están bloqueadas para este sitio. Permítelas en la configuración del navegador.",
    "activas": "", "inactivas": "",
  };
  if (estado === "cargando") return null;
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        {estado === "inactivas" && <button type="button" className="btn-suave gap-2" onClick={activar} disabled={ocupado}><Icono nombre="campana" />Activar notificaciones</button>}
        {estado === "activas" && <><button type="button" className="btn-suave" onClick={probar} disabled={ocupado}>Enviar prueba</button><button type="button" className="btn-suave" onClick={desactivar} disabled={ocupado}>Desactivar notificaciones</button></>}
      </div>
      {texto[estado] && <p className="max-w-xs text-right text-xs text-suave">{texto[estado]}</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`max-w-xs text-right text-xs ${msg.ok ? "text-emerald-800" : "text-red-700"}`}>{msg.t}</p>}
    </div>
  );
}
