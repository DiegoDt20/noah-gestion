"use client";
import Icono from "./Icono";
/** Abre el diálogo de impresión del navegador (también permite guardar como PDF). */
export default function Imprimir() {
  return <button type="button" className="btn-suave gap-2 print:hidden" onClick={() => window.print()}><Icono nombre="descargar" />Imprimir o guardar PDF</button>;
}
