// Registro de errores del servidor: una línea JSON por error no controlado.
// En Vercel aparecen en Logs (filtrar por "error_servidor"); en local, en la terminal.
// No incluye cuerpo, cookies, cabeceras ni parámetros de consulta, para no registrar datos personales o secretos.
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as Error & { digest?: string; code?: string };
  console.error(JSON.stringify({
    evento: "error_servidor",
    fecha: new Date().toISOString(),
    metodo: request.method,
    ruta: request.path.split("?")[0],
    tipo: context.routeType,
    plantilla: context.routePath,
    digest: e.digest,
    codigo: e.code,
    mensaje: String(e.message ?? e).slice(0, 300),
  }));
};
