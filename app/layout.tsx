import "./globals.css";
import type { Metadata, Viewport } from "next";
import { sesionActual } from "@/lib/auth";
import Navbar from "@/components/Navbar";
import { RecordatoriosProvider } from "@/components/RecordatoriosContext";

export const metadata: Metadata = {
  title: "NOAH TECH – Seguimiento de proyectos y tareas",
  applicationName: "NOAH TECH",
  appleWebApp: { capable: true, title: "NOAH TECH", statusBarStyle: "default" },
  icons: { icon: "/iconos/icono-192.png", apple: "/iconos/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f2f2f7" }, { media: "(prefers-color-scheme: dark)", color: "#000000" }] };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await sesionActual();
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {/* Aplica el tema antes del primer pintado para que no parpadee (claro, oscuro o el del sistema). */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("tema");var o=t==="oscuro"||(t!=="claro"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=o?"dark":"light"}catch(e){}` }} />
      </head>
      <body>
        {s ? (
          <RecordatoriosProvider>
            <Navbar s={s} />
            <main id="contenido" className="app-main">
              <div className="mx-auto max-w-7xl">{children}</div>
            </main>
          </RecordatoriosProvider>
        ) : children}
      </body>
    </html>
  );
}
