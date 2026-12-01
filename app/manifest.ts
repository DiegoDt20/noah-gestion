import type { MetadataRoute } from "next";

// App instalable: se sirve en /manifest.webmanifest (ruta pública en el middleware).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NOAH TECH · Seguimiento de proyectos",
    short_name: "NOAH TECH",
    description: "Seguimiento de proyectos, tareas, reportes de avance y alertas.",
    lang: "es",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f5fb",
    theme_color: "#5646d0",
    icons: [
      { src: "/iconos/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/iconos/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/iconos/icono-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Mis tareas", url: "/mis-tareas" },
      { name: "Recordatorios", url: "/recordatorios" },
      { name: "Alertas", url: "/alertas" },
    ],
  };
}
