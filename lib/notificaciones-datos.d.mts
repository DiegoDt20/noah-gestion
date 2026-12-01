export function suscripcionValida(s: unknown): { endpoint: string; p256dh: string; auth: string };
export interface Mensaje { clave: string; titulo: string; cuerpo: string; url: string }
export function componerMensajes(e: {
  id_usuario: number; rol: string;
  recordatorios: { titulo: string; momento: string; id_responsable: number; visto: boolean }[];
  alertas: { id_alerta: number; tipo: string; titulo: string; proyecto: string }[];
  enviadas: Set<string>; hoy: string; turno: "manana" | "tarde";
}): Mensaje[];
export function turno(hora: number): "manana" | "tarde";
